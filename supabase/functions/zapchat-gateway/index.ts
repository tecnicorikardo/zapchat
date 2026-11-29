import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import {
  createRemoteJWKSet,
  importPKCS8,
  SignJWT,
  jwtVerify,
} from "npm:jose@5.9.6";

const CLOCK_SKEW_SECONDS = 60;
const FIREBASE_PROJECT_ID = "gen-lang-client-0740582324";
const FIRESTORE_DATABASE_ID =
  "ai-studio-android-zapchat-a4f5b7c9-fafa-4c96-a1a5-e0fe14c5f095";
const FIREBASE_ISSUER = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
const FIREBASE_JWKS = createRemoteJWKSet(
  new URL(
    "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com",
  ),
);
const FIREBASE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const FCM_SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type JsonMap = Record<string, unknown>;

class GatewayError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

let cachedFcmAccessToken: string | null = null;
let cachedFcmTokenExpiry = 0;

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return jsonResponse(405, { error: "Method not allowed" });
  }

  try {
    const firebaseIdToken = bearerToken(request.headers.get("Authorization"));
    const uid = await verifyFirebaseIdToken(firebaseIdToken);
    const body = (await request.json()) as JsonMap;
    const action = readString(body, "action");

    if (action === "test_push") {
      const document = await readFirestoreDocument(["users", uid], firebaseIdToken);
      const fcmToken = firestoreString(document, "fcmToken");
      if (!fcmToken) {
        throw new GatewayError(404, "Este aparelho ainda não tem token de notificação. Abra o app novamente e tente outra vez.");
      }
      try {
        await sendFcmPush(
          fcmToken,
          "",
          `test-${crypto.randomUUID()}`,
          firestoreString(document, "displayName", "ZapChat"),
          "As notificações do ZapChat estão funcionando.",
          uid,
          true,
        );
        console.info("FCM test notification accepted");
      } catch (error) {
        const detail = errorMessage(error);
        if (detail.startsWith("FCM_SEND_FAILED:")) {
          throw new GatewayError(502, `O Firebase recusou o teste de push (${detail.slice("FCM_SEND_FAILED:".length)}).`);
        }
        throw error;
      }
      return jsonResponse(200, { sent: true });
    }

    const admin = createAdminClient();

    if (action === "sync_profile") {
      await syncOwnProfile(admin, uid, firebaseIdToken);
      return jsonResponse(200, { synced: true });
    }

    if (action === "sync_conversation") {
      const conversationId = readDocumentId(body, "conversationId");
      await syncConversation(admin, uid, firebaseIdToken, conversationId);
      return jsonResponse(200, { synced: true });
    }

    if (action === "send_message") {
      const conversationId = readDocumentId(body, "conversationId");
      const messageId = readDocumentId(body, "messageId");
      const pushSent = await syncMessageAndNotify(
        admin,
        uid,
        firebaseIdToken,
        conversationId,
        messageId,
      );
      return jsonResponse(200, { synced: true, pushSent });
    }

    throw new GatewayError(400, "Unsupported action");
  } catch (error) {
    const status = error instanceof GatewayError ? error.status : 500;
    if (status >= 500) {
      console.error("ZapChat gateway request failed", errorMessage(error));
    }
    return jsonResponse(status, {
      error:
        error instanceof GatewayError
          ? error.message
          : status >= 500
          ? "The secure sync request failed"
          : errorMessage(error),
    });
  }
});

function createAdminClient(): SupabaseClient {
  const url = Deno.env.get("SUPABASE_URL");
  const adminKey = readSupabaseSecretKey();
  if (!url || !adminKey) {
    throw new GatewayError(500, "Supabase function secrets are missing");
  }
  return createClient(url, adminKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function readSupabaseSecretKey(): string | undefined {
  // Set this custom-named Supabase Edge Function secret independently from
  // Supabase's legacy service_role key so that legacy keys can be disabled.
  return Deno.env.get("ZAPCHAT_SUPABASE_SECRET_KEY");
}

function bearerToken(header: string | null): string {
  const match = header?.match(/^Bearer\s+(.+)$/i);
  if (!match) throw new GatewayError(401, "Firebase sign-in is required");
  return match[1];
}

async function verifyFirebaseIdToken(token: string): Promise<string> {
  try {
    const { payload } = await jwtVerify(token, FIREBASE_JWKS, {
      issuer: FIREBASE_ISSUER,
      audience: FIREBASE_PROJECT_ID,
      algorithms: ["RS256"],
      requiredClaims: ["exp", "iat", "sub", "auth_time"],
      clockTolerance: 60,
    });
    const now = Math.floor(Date.now() / 1000);
    if (
      typeof payload.sub !== "string" ||
      payload.sub.length === 0 ||
      payload.sub.length > 128 ||
      typeof payload.iat !== "number" || payload.iat > now + CLOCK_SKEW_SECONDS ||
      typeof payload.auth_time !== "number" || payload.auth_time > now + CLOCK_SKEW_SECONDS
    ) {
      throw new GatewayError(401, "Firebase token has no user ID");
    }
    return payload.sub;
  } catch {
    throw new GatewayError(401, "Firebase sign-in token is invalid or expired");
  }
}

async function readFirestoreDocument(
  path: string[],
  firebaseIdToken: string,
): Promise<JsonMap> {
  const encodedPath = path.map(encodeURIComponent).join("/");
  const url =
    `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}` +
    `/databases/${FIRESTORE_DATABASE_ID}/documents/${encodedPath}`;
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${firebaseIdToken}` },
  });
  if (response.status === 404) {
    throw new GatewayError(404, "The matching Firestore record was not found");
  }
  if (!response.ok) {
    throw new GatewayError(
      502,
      `Could not verify the Firestore record (${response.status})`,
    );
  }
  return (await response.json()) as JsonMap;
}

function firestoreField(
  document: JsonMap,
  fieldName: string,
): JsonMap | undefined {
  const fields = document.fields;
  if (!isObject(fields)) return undefined;
  const value = fields[fieldName];
  return isObject(value) ? value : undefined;
}

function firestoreString(
  document: JsonMap,
  fieldName: string,
  fallback = "",
): string {
  const value = firestoreField(document, fieldName)?.stringValue;
  return typeof value === "string" ? value : fallback;
}

function firestoreBoolean(
  document: JsonMap,
  fieldName: string,
  fallback = false,
): boolean {
  const value = firestoreField(document, fieldName)?.booleanValue;
  return typeof value === "boolean" ? value : fallback;
}

function firestoreTimestamp(
  document: JsonMap,
  fieldName: string,
): string | null {
  const value = firestoreField(document, fieldName)?.timestampValue;
  return typeof value === "string" ? value : null;
}

function firestoreStringArray(document: JsonMap, fieldName: string): string[] {
  const arrayValue = firestoreField(document, fieldName)?.arrayValue;
  if (!isObject(arrayValue) || !Array.isArray(arrayValue.values)) return [];
  return arrayValue.values.flatMap((item) =>
    isObject(item) && typeof item.stringValue === "string"
      ? [item.stringValue]
      : [],
  );
}

function firestoreStringMap(
  document: JsonMap,
  fieldName: string,
): Record<string, string> {
  const mapValue = firestoreField(document, fieldName)?.mapValue;
  if (!isObject(mapValue) || !isObject(mapValue.fields)) return {};
  return Object.fromEntries(
    Object.entries(mapValue.fields).flatMap(([key, value]) =>
      isObject(value) && typeof value.stringValue === "string"
        ? [[key, value.stringValue]]
        : [],
    ),
  );
}

async function syncOwnProfile(
  admin: SupabaseClient,
  uid: string,
  firebaseIdToken: string,
): Promise<void> {
  const document = await readFirestoreDocument(["users", uid], firebaseIdToken);
  const email = firestoreString(document, "email", `${uid}@zapchat.local`);
  const profile = {
    id: uid,
    email,
    display_name: firestoreString(
      document,
      "displayName",
      "Usuário ZapChat",
    ).slice(0, 80),
    bio: firestoreString(document, "bio", "Disponível no ZapChat").slice(
      0,
      200,
    ),
    avatar_url: nullableString(firestoreString(document, "avatarUrl")),
    is_online: firestoreBoolean(document, "online"),
    show_online_status: firestoreBoolean(document, "showOnlineStatus", true),
    fcm_token: nullableString(firestoreString(document, "fcmToken")),
    last_seen:
      firestoreTimestamp(document, "lastSeenAt") || new Date().toISOString(),
  };
  const { error } = await admin
    .from("profiles")
    .upsert(profile, { onConflict: "id" });
  if (error) {
    console.error("Could not sync profile in Supabase", error.message);
    throw new GatewayError(500, `Could not sync profile (${error.code})`);
  }
}

async function syncConversation(
  admin: SupabaseClient,
  uid: string,
  firebaseIdToken: string,
  conversationId: string,
): Promise<{
  participantUids: string[];
  participantNames: Record<string, string>;
}> {
  const document = await readFirestoreDocument(
    ["conversations", conversationId],
    firebaseIdToken,
  );
  const participantUids = firestoreStringArray(document, "participantUids");
  if (
    participantUids.length !== 2 ||
    new Set(participantUids).size !== 2 ||
    !participantUids.includes(uid) ||
    [...participantUids].sort().join("_") !== conversationId
  ) {
    throw new GatewayError(
      403,
      "The signed-in user is not a valid conversation participant",
    );
  }

  await syncOwnProfile(admin, uid, firebaseIdToken);
  const participantNames = firestoreStringMap(document, "participantNames");
  const [participantOne, participantTwo] = [...participantUids].sort();
  await ensureProfileExists(
    admin,
    participantTwo === uid ? participantOne : participantTwo,
    participantNames,
  );

  const conversation = {
    id: conversationId,
    participant_one: participantOne,
    participant_two: participantTwo,
    last_message: firestoreString(document, "lastMessage").slice(0, 1000),
    last_message_type: normalizeMessageType(
      firestoreString(document, "lastMessageType"),
    ),
    last_message_sender_id: nullableString(
      firestoreString(document, "lastMessageSenderId"),
    ),
    last_message_at:
      firestoreTimestamp(document, "lastMessageAt") || new Date().toISOString(),
  };
  const { error } = await admin
    .from("conversations")
    .upsert(conversation, { onConflict: "id" });
  if (error)
    throw new GatewayError(500, `Could not sync conversation (${error.code})`);
  return { participantUids, participantNames };
}

async function ensureProfileExists(
  admin: SupabaseClient,
  participantUid: string,
  participantNames: Record<string, string>,
): Promise<void> {
  const { data, error } = await admin
    .from("profiles")
    .select("id")
    .eq("id", participantUid)
    .maybeSingle();
  if (error)
    throw new GatewayError(
      500,
      `Could not check participant profile (${error.code})`,
    );
  if (data) return;

  const { error: insertError } = await admin.from("profiles").upsert(
    {
      id: participantUid,
      email: `${participantUid}@zapchat.local`,
      display_name: (
        participantNames[participantUid] || "Usuário ZapChat"
      ).slice(0, 80),
      bio: "Disponível no ZapChat",
      is_online: false,
      show_online_status: false,
    },
    { onConflict: "id", ignoreDuplicates: true },
  );
  if (insertError)
    throw new GatewayError(
      500,
      `Could not initialize participant profile (${insertError.code})`,
    );
}

async function syncMessageAndNotify(
  admin: SupabaseClient,
  uid: string,
  firebaseIdToken: string,
  conversationId: string,
  messageId: string,
): Promise<boolean> {
  const conversation = await syncConversation(
    admin,
    uid,
    firebaseIdToken,
    conversationId,
  );
  const messageDocument = await readFirestoreDocument(
    ["conversations", conversationId, "messages", messageId],
    firebaseIdToken,
  );
  const senderId = firestoreString(messageDocument, "senderId");
  const messageConversationId = firestoreString(
    messageDocument,
    "conversationId",
  );
  if (senderId !== uid || messageConversationId !== conversationId) {
    throw new GatewayError(
      403,
      "The Firestore message does not belong to the signed-in user",
    );
  }

  const messageType = normalizeMessageType(
    firestoreString(messageDocument, "messageType"),
  );
  const createdAt =
    firestoreTimestamp(messageDocument, "createdAt") ||
    new Date().toISOString();
  const row = {
    firebase_message_id: messageId,
    conversation_id: conversationId,
    sender_id: uid,
    content: firestoreString(messageDocument, "content").slice(0, 4000),
    media_url: nullableString(firestoreString(messageDocument, "mediaUrl")),
    media_name:
      nullableString(firestoreString(messageDocument, "mediaName"))?.slice(
        0,
        255,
      ) || null,
    message_type: messageType,
    status: firestoreString(messageDocument, "status", "SENT"),
    is_deleted: firestoreBoolean(messageDocument, "deleted"),
    created_at: createdAt,
    updated_at: firestoreTimestamp(messageDocument, "updatedAt") || createdAt,
  };

  const { error: insertError } = await admin.from("messages").upsert(row, {
    onConflict: "firebase_message_id",
    ignoreDuplicates: true,
  });
  if (insertError)
    throw new GatewayError(500, `Could not sync message (${insertError.code})`);

  const { data: savedMessage, error: readError } = await admin
    .from("messages")
    .select("push_sent_at")
    .eq("firebase_message_id", messageId)
    .single();
  if (readError || !savedMessage) {
    throw new GatewayError(
      500,
      `Could not read the synced message (${readError?.code || "missing"})`,
    );
  }
  if (savedMessage.push_sent_at) return false;

  // Push de grupo será implementado futuramente.
  // Atualmente suporta apenas conversas 1-1 (dois participantes).
  // Para grupos (3+ participantes), a mensagem é replicada mas push retorna false.
  if (conversation.participantUids.length !== 2) {
    // Grupo: não envia push
    return false;
  }
  
  const recipientUid = conversation.participantUids.find(
    (participant) => participant !== uid,
  );
  if (!recipientUid) return false;  // Fallback: não deveria acontecer após validação acima
  const { data: recipient, error: recipientError } = await admin
    .from("profiles")
    .select("fcm_token")
    .eq("id", recipientUid)
    .maybeSingle();
  if (recipientError)
    throw new GatewayError(
      500,
      `Could not load recipient token (${recipientError.code})`,
    );
  const fcmToken = recipient?.fcm_token;
  if (typeof fcmToken !== "string" || fcmToken.length === 0) return false;

  try {
    await sendFcmPush(
      fcmToken,
      conversationId,
      messageId,
      conversation.participantNames[uid] || "Nova mensagem",
      notificationPreview(row.message_type, row.media_name, row.content),
      uid,
    );
    const { error: updateError } = await admin
      .from("messages")
      .update({ push_sent_at: new Date().toISOString() })
      .eq("firebase_message_id", messageId);
    if (updateError)
      throw new GatewayError(
        500,
        `Could not mark push as sent (${updateError.code})`,
      );
    return true;
  } catch (error) {
    if (isStaleFcmToken(error)) {
      await admin
        .from("profiles")
        .update({ fcm_token: null })
        .eq("id", recipientUid);
    }
    throw error;
  }
}

async function sendFcmPush(
  token: string,
  conversationId: string,
  messageId: string,
  senderName: string,
  preview: string,
  senderUid: string,
  isTest = false,
): Promise<void> {
  const account = readFirebaseServiceAccount();
  const accessToken = await getFcmAccessToken(account);
  const response = await fetch(
    `https://fcm.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/messages:send`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        message: {
          token,
          notification: {
            title: senderName.slice(0, 80),
            body: preview.slice(0, 160),
          },
          data: {
            conversationId,
            messageId,
            senderName: senderName.slice(0, 80),
            senderUid,
            preview: preview.slice(0, 160),
            ...(isTest ? { test: "true" } : {}),
          },
          android: {
            priority: "HIGH",
            ttl: "3600s",
            notification: { channel_id: "zapchat_messages" },
          },
        },
      }),
    },
  );
  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    const errorCode =
      errorBody?.error?.details?.[0]?.errorCode ||
      errorBody?.error?.status ||
      `HTTP_${response.status}`;
    throw new Error(`FCM_SEND_FAILED:${errorCode}`);
  }
}

async function getFcmAccessToken(account: JsonMap): Promise<string> {
  if (cachedFcmAccessToken && cachedFcmTokenExpiry > Date.now() + 60_000) {
    return cachedFcmAccessToken;
  }
  const serviceEmail = readString(account, "client_email");
  const privateKey = readString(account, "private_key").replace(/\\n/g, "\n");
  const signingKey = await importPKCS8(privateKey, "RS256");
  const assertion = await new SignJWT({ scope: FCM_SCOPE })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(serviceEmail)
    .setAudience(FIREBASE_TOKEN_URL)
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(signingKey);
  const response = await fetch(FIREBASE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || typeof result.access_token !== "string") {
    throw new Error("FCM_OAUTH_TOKEN_FAILED");
  }
  cachedFcmAccessToken = result.access_token;
  cachedFcmTokenExpiry = Date.now() + Number(result.expires_in || 3600) * 1000;
  return cachedFcmAccessToken;
}

function readFirebaseServiceAccount(): JsonMap {
  const raw = Deno.env.get("FIREBASE_SERVICE_ACCOUNT_JSON");
  if (!raw)
    throw new GatewayError(
      500,
      "Firebase messaging credentials are not configured",
    );
  try {
    const account = JSON.parse(raw) as JsonMap;
    if (
      account.project_id !== FIREBASE_PROJECT_ID ||
      typeof account.client_email !== "string" ||
      typeof account.private_key !== "string"
    ) {
      throw new Error("Invalid service account fields");
    }
    return account;
  } catch {
    throw new GatewayError(500, "Firebase messaging credentials are invalid");
  }
}

function notificationPreview(
  type: string,
  mediaName: string | null,
  content: string,
): string {
  if (type === "IMAGE") return "📷 Foto";
  if (type === "FILE") return mediaName ? `📎 ${mediaName}` : "📎 Documento";
  return content || "Nova mensagem";
}

function normalizeMessageType(value: string): "TEXT" | "IMAGE" | "FILE" {
  return value === "IMAGE" || value === "FILE" ? value : "TEXT";
}

function nullableString(value: string): string | null {
  return value.length > 0 ? value : null;
}

function readString(body: JsonMap, key: string): string {
  const value = body[key];
  if (typeof value !== "string" || value.length === 0) {
    throw new GatewayError(400, `Missing or invalid ${key}`);
  }
  return value;
}

function readDocumentId(body: JsonMap, key: string): string {
  const value = readString(body, key);
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(value)) {
    throw new GatewayError(400, `Invalid ${key}`);
  }
  return value;
}

function isObject(value: unknown): value is JsonMap {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStaleFcmToken(error: unknown): boolean {
  return error instanceof Error && error.message.includes("UNREGISTERED");
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown error";
}

function jsonResponse(status: number, body: JsonMap): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
