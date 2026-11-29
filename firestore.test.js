const {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} = require("@firebase/rules-unit-testing");
const { test, before, after, beforeEach } = require("node:test");
const fs = require("node:fs");

let testEnv;
const PROJECT_ID = process.env.GCP_PROJECT || "demo-no-project";
const ALICE_UID = "alice_uid_123";
const BOB_UID = "bob_uid_456";
const EVE_UID = "eve_uid_789";
const CONV_ID = "alice_uid_123_bob_uid_456";
const ALICE_EMAIL_HASH = "a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2";

const [emulatorHost, emulatorPortStr] = (process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8085").split(":");
const emulatorPort = parseInt(emulatorPortStr, 10);

before(async () => {
  const rules = fs.readFileSync("./firestore.rules", "utf8");
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: emulatorHost,
      port: emulatorPort,
    },
  });
});

after(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

beforeEach(async () => {
  if (testEnv) {
    await testEnv.clearFirestore();
  }
});

test("Unauthenticated users are denied on users, directory, conversations, and messages", async () => {
  const unauthDb = testEnv.unauthenticatedContext().firestore();
  await assertFails(unauthDb.collection("users").doc(ALICE_UID).get());
  await assertFails(unauthDb.collection("directory").doc(ALICE_EMAIL_HASH).get());
  await assertFails(unauthDb.collection("conversations").where("participantUids", "array-contains", ALICE_UID).get());
  await assertFails(unauthDb.collection("conversations").doc(CONV_ID).collection("messages").get());
});

test("User profile enforces owner-only PII access and partial updates", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const now = new Date(Date.now() - 2000);

  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).set({
      userId: ALICE_UID,
      email: "alice@example.com",
      displayName: "Alice Silva",
      username: "alice_silva",
      isDiscoverable: true,
      bio: "Disponível",
      online: true,
      showOnlineStatus: true,
      lastSeenAt: now,
      createdAt: now,
      updatedAt: now,
    })
  );

  // Partial profile update succeeds
  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).update({
      displayName: "Alice M. Silva",
      bio: "Em reunião",
      updatedAt: new Date(Date.now() - 1000),
    })
  );

  // Cross-user PII read & write fails
  await assertFails(bobDb.collection("users").doc(ALICE_UID).get());
  await assertFails(bobDb.collection("users").doc(ALICE_UID).update({ bio: "Hacked" }));

  // Immutable email / createdAt tamper fails
  await assertFails(
    aliceDb.collection("users").doc(ALICE_UID).update({
      email: "spoofed@example.com",
      updatedAt: new Date(Date.now() - 500),
    })
  );

  // @DocumentId `id` key injection fails
  await assertFails(
    aliceDb.collection("users").doc(ALICE_UID).set({
      id: ALICE_UID,
      userId: ALICE_UID,
      email: "alice@example.com",
      displayName: "Alice",
      bio: "Hi",
      online: true,
      showOnlineStatus: true,
      lastSeenAt: now,
      createdAt: now,
      updatedAt: now,
    })
  );
});

test("Directory is private to owner for get/delete and blocks create/update/list/cross-user get", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const now = new Date(Date.now() - 2000);

  // Client create on legacy directory is denied
  await assertFails(
    aliceDb.collection("directory").doc(ALICE_EMAIL_HASH).set({
      userId: ALICE_UID,
      displayName: "Alice Silva",
      bio: "Disponível",
      online: true,
      showOnlineStatus: true,
      lastSeenAt: now,
      createdAt: now,
      updatedAt: now,
    })
  );

  // Seed legacy directory entry with rules disabled
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await context.firestore().collection("directory").doc(ALICE_EMAIL_HASH).set({
      userId: ALICE_UID,
      displayName: "Alice Silva",
      bio: "Disponível",
      online: true,
      showOnlineStatus: true,
      lastSeenAt: now,
      createdAt: now,
      updatedAt: now,
    });
  });

  // Owner can read own legacy directory entry; another user cannot
  await assertSucceeds(aliceDb.collection("directory").doc(ALICE_EMAIL_HASH).get());
  await assertFails(bobDb.collection("directory").doc(ALICE_EMAIL_HASH).get());

  // List scraping and updates are denied
  await assertFails(bobDb.collection("directory").get());
  await assertFails(
    bobDb.collection("directory").doc(ALICE_EMAIL_HASH).update({
      displayName: "Hijacked",
      updatedAt: new Date(Date.now() - 1000),
    })
  );

  // Owner can delete own legacy directory entry
  await assertSucceeds(aliceDb.collection("directory").doc(ALICE_EMAIL_HASH).delete());
});

test("Discoverable usernames can be created, found, and updated without changing creation time", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const now = new Date(Date.now() - 2000);
  const usernameRef = aliceDb.collection("usernames").doc("alice_123");

  await assertSucceeds(usernameRef.set({
    userId: ALICE_UID,
    username: "alice_123",
    displayName: "Alice Silva",
    nameSearchTokens: ["al", "ali", "alice", "si", "sil", "silva"],
    bio: "Disponível",
    isDiscoverable: true,
    createdAt: now,
  }));

  const matches = await assertSucceeds(
    bobDb.collection("usernames")
      .where("isDiscoverable", "==", true)
      .where("nameSearchTokens", "array-contains", "alice")
      .get()
  );
  if (matches.size !== 1) throw new Error("Expected the discoverable user to be searchable");

  await assertSucceeds(usernameRef.set({
    userId: ALICE_UID,
    username: "alice_123",
    displayName: "Alice M. Silva",
    nameSearchTokens: ["al", "ali", "alice", "m", "si", "sil", "silva"],
    bio: "Atualizada",
    isDiscoverable: true,
  }, { merge: true }));

  const updated = await assertSucceeds(usernameRef.get());
  if (updated.data().createdAt.toMillis() !== now.getTime()) {
    throw new Error("Updating a username entry must preserve createdAt");
  }
});

test("Private usernames are hidden from other users", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const now = new Date(Date.now() - 2000);

  await assertSucceeds(aliceDb.collection("usernames").doc("alice_123").set({
    userId: ALICE_UID,
    username: "alice_123",
    displayName: "Alice Silva",
    nameSearchTokens: ["al", "ali", "alice", "si", "sil", "silva"],
    bio: "Disponível",
    isDiscoverable: false,
    createdAt: now,
  }));

  await assertFails(bobDb.collection("usernames").doc("alice_123").get());
  const matches = await assertSucceeds(
    bobDb.collection("usernames")
      .where("isDiscoverable", "==", true)
      .where("nameSearchTokens", "array-contains", "alice")
      .get()
  );
  if (!matches.empty) throw new Error("Private username must not appear in search results");
});

test("Conversations and messages isolate access strictly to participants", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const eveDb = testEnv.authenticatedContext(EVE_UID).firestore();
  const now = new Date(Date.now() - 5000);

  // A participant can check the deterministic conversation path before it exists.
  const missingConversation = await assertSucceeds(
    bobDb.collection("conversations").doc(CONV_ID).get()
  );
  if (missingConversation.exists) throw new Error("Conversation should not exist yet");

  await assertSucceeds(
    aliceDb.collection("conversations").doc(CONV_ID).set({
      participantUids: [ALICE_UID, BOB_UID],
      participantNames: { [ALICE_UID]: "Alice", [BOB_UID]: "Bob" },
      participantAvatars: {},
      lastMessage: "",
      lastMessageType: "TEXT",
      lastMessageSenderId: "",
      lastMessageAt: now,
      typingUserIds: [],
      unreadCounts: { [ALICE_UID]: 0, [BOB_UID]: 0 },
      createdAt: now,
      updatedAt: now,
    })
  );

  // Participant filtered list query succeeds; unfiltered query fails
  await assertSucceeds(
    bobDb.collection("conversations").where("participantUids", "array-contains", BOB_UID).get()
  );
  await assertFails(bobDb.collection("conversations").get());

  // Non-participant Eve cannot read conversation doc, run unfiltered list, or query Alice's chats
  await assertFails(eveDb.collection("conversations").doc(CONV_ID).get());
  await assertFails(eveDb.collection("conversations").get());
  await assertFails(
    eveDb.collection("conversations").where("participantUids", "array-contains", ALICE_UID).get()
  );

  // Alice sends a message
  await assertSucceeds(
    aliceDb.collection("conversations").doc(CONV_ID).collection("messages").doc("msg_1").set({
      conversationId: CONV_ID,
      senderId: ALICE_UID,
      participantUids: [ALICE_UID, BOB_UID],
      content: "Olá Bob!",
      messageType: "TEXT",
      status: "SENT",
      deleted: false,
      createdAt: now,
      updatedAt: now,
    })
  );

  // Bob queries messages with participantUids filter and marks message READ
  await assertSucceeds(
    bobDb.collection("conversations").doc(CONV_ID).collection("messages")
      .where("participantUids", "array-contains", BOB_UID)
      .get()
  );
  await assertSucceeds(
    bobDb.collection("conversations").doc(CONV_ID).collection("messages").doc("msg_1").update({
      status: "READ",
      updatedAt: new Date(Date.now() - 1000),
    })
  );

  // Bob CANNOT edit Alice's message content
  await assertFails(
    bobDb.collection("conversations").doc(CONV_ID).collection("messages").doc("msg_1").update({
      content: "Tampered",
      updatedAt: new Date(Date.now() - 500),
    })
  );

  // Eve CANNOT read or inject messages
  await assertFails(
    eveDb.collection("conversations").doc(CONV_ID).collection("messages").doc("msg_1").get()
  );
  await assertFails(
    eveDb.collection("conversations").doc(CONV_ID).collection("messages").doc("msg_2").set({
      conversationId: CONV_ID,
      senderId: EVE_UID,
      participantUids: [ALICE_UID, BOB_UID],
      content: "Intruder",
      messageType: "TEXT",
      status: "SENT",
      deleted: false,
      createdAt: now,
      updatedAt: now,
    })
  );
});

test("Conversation creation requires the authenticated participant and deterministic ID", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const now = new Date(Date.now() - 2000);
  const conversation = {
    participantUids: [ALICE_UID, BOB_UID],
    participantNames: { [ALICE_UID]: "Alice", [BOB_UID]: "Bob" },
    participantAvatars: {},
    lastMessage: "",
    lastMessageType: "TEXT",
    lastMessageSenderId: "",
    lastMessageAt: now,
    typingUserIds: [],
    unreadCounts: { [ALICE_UID]: 0, [BOB_UID]: 0 },
    createdAt: now,
    updatedAt: now,
  };

  await assertFails(aliceDb.collection("conversations").doc("wrong_id").set(conversation));
  await assertFails(
    aliceDb.collection("conversations").doc(CONV_ID).set({
      ...conversation,
      participantUids: [BOB_UID, EVE_UID],
    })
  );
  await assertSucceeds(aliceDb.collection("conversations").doc(CONV_ID).set(conversation));
});

test("Non-admin group members cannot promote themselves or remove another member", async () => {
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const groupId = "group_0123456789abcdef0123456789abcdef";
  const group = {
    participantUids: [ALICE_UID, BOB_UID, EVE_UID],
    participantNames: { [ALICE_UID]: "Alice", [BOB_UID]: "Bob", [EVE_UID]: "Eve" },
    participantAvatars: {},
    groupName: "Equipe",
    groupDescription: "",
    createdBy: ALICE_UID,
    adminUids: [ALICE_UID],
    isGroup: true,
    lastMessage: "",
    lastMessageType: "TEXT",
    lastMessageSenderId: "",
    lastMessageAt: new Date(Date.now() - 2000),
    typingUserIds: [],
    unreadCounts: { [ALICE_UID]: 0, [BOB_UID]: 0, [EVE_UID]: 0 },
    createdAt: new Date(Date.now() - 4000),
    updatedAt: new Date(Date.now() - 2000),
  };
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await context.firestore().collection("conversations").doc(groupId).set(group);
  });

  const ref = bobDb.collection("conversations").doc(groupId);
  await assertFails(ref.update({ adminUids: [ALICE_UID, BOB_UID], updatedAt: new Date(Date.now() - 1000) }));
  await assertFails(ref.update({
    participantUids: [ALICE_UID, BOB_UID],
    participantNames: { [ALICE_UID]: "Alice", [BOB_UID]: "Bob" },
    participantAvatars: {},
    adminUids: [ALICE_UID],
    unreadCounts: { [ALICE_UID]: 0, [BOB_UID]: 0 },
    updatedAt: new Date(Date.now() - 1000),
  }));
  await assertFails(ref.update({ groupName: "Nome alterado por participante" }));
});

test("Last admin may leave only when administration is transferred", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const groupId = "group_abcdef0123456789abcdef0123456789";
  const group = {
    participantUids: [ALICE_UID, BOB_UID, EVE_UID],
    participantNames: { [ALICE_UID]: "Alice", [BOB_UID]: "Bob", [EVE_UID]: "Eve" },
    participantAvatars: {},
    groupName: "Equipe",
    groupDescription: "",
    createdBy: ALICE_UID,
    adminUids: [ALICE_UID],
    isGroup: true,
    lastMessage: "",
    lastMessageType: "TEXT",
    lastMessageSenderId: "",
    lastMessageAt: new Date(Date.now() - 4000),
    typingUserIds: [],
    unreadCounts: { [ALICE_UID]: 0, [BOB_UID]: 0, [EVE_UID]: 0 },
    createdAt: new Date(Date.now() - 5000),
    updatedAt: new Date(Date.now() - 4000),
  };
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await context.firestore().collection("conversations").doc(groupId).set(group);
  });
  const ref = aliceDb.collection("conversations").doc(groupId);

  await assertFails(ref.update({
    participantUids: [BOB_UID, EVE_UID],
    participantNames: { [BOB_UID]: "Bob", [EVE_UID]: "Eve" },
    participantAvatars: {},
    adminUids: [],
    unreadCounts: { [BOB_UID]: 0, [EVE_UID]: 0 },
    updatedAt: new Date(Date.now() - 1000),
  }));
  await assertSucceeds(ref.update({
    participantUids: [BOB_UID, EVE_UID],
    participantNames: { [BOB_UID]: "Bob", [EVE_UID]: "Eve" },
    participantAvatars: {},
    adminUids: [BOB_UID],
    unreadCounts: { [BOB_UID]: 0, [EVE_UID]: 0 },
    updatedAt: new Date(Date.now() - 1000),
  }));
});

test("Reading an unrelated nonexistent conversation is denied", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const unrelatedMissingId = "some_other_user_somebody_else";
  await assertFails(aliceDb.collection("conversations").doc(unrelatedMissingId).get());
});

test("Users can save a contact only under their own UID and matching contact UID", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const now = new Date(Date.now() - 1000);
  const contact = {
    contactUid: BOB_UID,
    displayName: "Bob Silva",
    username: "bob_silva",
    bio: "Disponível",
    emailHash: BOB_UID,
    createdAt: now,
    updatedAt: now,
  };

  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).collection("contacts").doc(BOB_UID).set(contact)
  );
  await assertFails(
    bobDb.collection("users").doc(ALICE_UID).collection("contacts").doc(BOB_UID).set(contact)
  );
  await assertFails(
    aliceDb.collection("users").doc(ALICE_UID).collection("contacts").doc(EVE_UID).set(contact)
  );
});

test("Common participant can leave legacy group without createdBy/adminUids", async () => {
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const legacyGroupId = "group_11111111222222223333333344444444";
  const legacyGroup = {
    participantUids: [ALICE_UID, BOB_UID, EVE_UID],
    participantNames: { [ALICE_UID]: "Alice", [BOB_UID]: "Bob", [EVE_UID]: "Eve" },
    participantAvatars: {},
    groupName: "Grupo Antigo",
    groupDescription: "",
    createdBy: "",  // Legacy: no createdBy
    adminUids: [],  // Legacy: no adminUids
    isGroup: true,
    lastMessage: "",
    lastMessageType: "TEXT",
    lastMessageSenderId: "",
    lastMessageAt: new Date(Date.now() - 4000),
    typingUserIds: [],
    unreadCounts: { [ALICE_UID]: 0, [BOB_UID]: 0, [EVE_UID]: 0 },
    createdAt: new Date(Date.now() - 10000),
    updatedAt: new Date(Date.now() - 4000),
  };
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await context.firestore().collection("conversations").doc(legacyGroupId).set(legacyGroup);
  });

  // Bob (common participant) can leave the legacy group by removing only his own UID
  const ref = bobDb.collection("conversations").doc(legacyGroupId);
  await assertSucceeds(ref.update({
    participantUids: [ALICE_UID, EVE_UID],
    participantNames: { [ALICE_UID]: "Alice", [EVE_UID]: "Eve" },
    participantAvatars: {},
    adminUids: [],  // adminUids remains empty
    unreadCounts: { [ALICE_UID]: 0, [EVE_UID]: 0 },
    updatedAt: new Date(Date.now() - 1000),
  }));
});

test("Common participant cannot remove another from legacy group", async () => {
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const legacyGroupId = "group_55555555666666667777777788888888";
  const legacyGroup = {
    participantUids: [ALICE_UID, BOB_UID, EVE_UID],
    participantNames: { [ALICE_UID]: "Alice", [BOB_UID]: "Bob", [EVE_UID]: "Eve" },
    participantAvatars: {},
    groupName: "Grupo Antigo 2",
    groupDescription: "",
    createdBy: "",  // Legacy: no createdBy
    adminUids: [],  // Legacy: no adminUids
    isGroup: true,
    lastMessage: "",
    lastMessageType: "TEXT",
    lastMessageSenderId: "",
    lastMessageAt: new Date(Date.now() - 4000),
    typingUserIds: [],
    unreadCounts: { [ALICE_UID]: 0, [BOB_UID]: 0, [EVE_UID]: 0 },
    createdAt: new Date(Date.now() - 10000),
    updatedAt: new Date(Date.now() - 4000),
  };
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await context.firestore().collection("conversations").doc(legacyGroupId).set(legacyGroup);
  });

  // Bob (common participant) CANNOT remove Eve from the legacy group
  const ref = bobDb.collection("conversations").doc(legacyGroupId);
  await assertFails(ref.update({
    participantUids: [ALICE_UID, BOB_UID],  // Trying to remove Eve
    participantNames: { [ALICE_UID]: "Alice", [BOB_UID]: "Bob" },
    participantAvatars: {},
    adminUids: [],
    unreadCounts: { [ALICE_UID]: 0, [BOB_UID]: 0 },
    updatedAt: new Date(Date.now() - 1000),
  }));
});

// ===== GRUPO LEGADO - SAÍDA (7 testes revisados) =====

test("Grupo legado: participante pode sair removendo apenas próprio UID", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const legacyGroupId = "legacy_group_123";
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await context.firestore().collection("conversations").doc(legacyGroupId).set({
      participantUids: [ALICE_UID, BOB_UID, EVE_UID],
      participantNames: { [ALICE_UID]: "Alice", [BOB_UID]: "Bob", [EVE_UID]: "Eve" },
      participantAvatars: {},
      unreadCounts: { [ALICE_UID]: 0, [BOB_UID]: 2, [EVE_UID]: 1 },
      isGroup: true,
      groupName: "Grupo Legado",
      createdBy: "",  // legado
      adminUids: [],  // legado
      lastMessage: "msg",
      lastMessageType: "TEXT",
      lastMessageSenderId: ALICE_UID,
      lastMessageAt: new Date(Date.now() - 2000),
      typingUserIds: [],
      createdAt: new Date(Date.now() - 10000),
      updatedAt: new Date(Date.now() - 2000)
    });
  });
  
  // Alice sai: remove apenas próprio UID
  await assertSucceeds(aliceDb.collection("conversations").doc(legacyGroupId).update({
    participantUids: [BOB_UID, EVE_UID],
    participantNames: { [BOB_UID]: "Bob", [EVE_UID]: "Eve" },
    participantAvatars: {},
    unreadCounts: { [BOB_UID]: 2, [EVE_UID]: 1 },
    adminUids: [],
    updatedAt: new Date(Date.now() - 1000)
  }));
});

test("Grupo legado: participante NÃO pode sair alterando adminUids para não-vazio", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const legacyGroupId = "legacy_group_234";
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await context.firestore().collection("conversations").doc(legacyGroupId).set({
      participantUids: [ALICE_UID, BOB_UID, EVE_UID],
      participantNames: { [ALICE_UID]: "Alice", [BOB_UID]: "Bob", [EVE_UID]: "Eve" },
      participantAvatars: {},
      unreadCounts: { [ALICE_UID]: 0, [BOB_UID]: 2, [EVE_UID]: 1 },
      isGroup: true,
      groupName: "Grupo Legado",
      createdBy: "",
      adminUids: [],
      lastMessage: "msg",
      lastMessageType: "TEXT",
      lastMessageSenderId: ALICE_UID,
      lastMessageAt: new Date(Date.now() - 2000),
      typingUserIds: [],
      createdAt: new Date(Date.now() - 10000),
      updatedAt: new Date(Date.now() - 2000)
    });
  });
  
  // Alice tenta sair E adicionar adminUids (NÃO permitido - mas o Kotlin escreve adminUids vazio, então o teste valida que apenas [] é permitido)
  await assertFails(aliceDb.collection("conversations").doc(legacyGroupId).update({
    participantUids: [BOB_UID, EVE_UID],
    participantNames: { [BOB_UID]: "Bob", [EVE_UID]: "Eve" },
    participantAvatars: {},
    unreadCounts: { [BOB_UID]: 2, [EVE_UID]: 1 },
    adminUids: [BOB_UID],  // Tentando promover - NÃO permitido
    updatedAt: new Date(Date.now() - 1000)
  }));
});

test("Grupo legado: participante NÃO pode sair renomeando o grupo", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const legacyGroupId = "legacy_group_345";
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await context.firestore().collection("conversations").doc(legacyGroupId).set({
      participantUids: [ALICE_UID, BOB_UID, EVE_UID],
      participantNames: { [ALICE_UID]: "Alice", [BOB_UID]: "Bob", [EVE_UID]: "Eve" },
      participantAvatars: {},
      unreadCounts: { [ALICE_UID]: 0, [BOB_UID]: 2, [EVE_UID]: 1 },
      isGroup: true,
      groupName: "Grupo Legado",
      groupDescription: "Descrição",
      createdBy: "",
      adminUids: [],
      lastMessage: "msg",
      lastMessageType: "TEXT",
      lastMessageSenderId: ALICE_UID,
      lastMessageAt: new Date(Date.now() - 2000),
      typingUserIds: [],
      createdAt: new Date(Date.now() - 10000),
      updatedAt: new Date(Date.now() - 2000)
    });
  });
  
  await assertFails(aliceDb.collection("conversations").doc(legacyGroupId).update({
    participantUids: [BOB_UID, EVE_UID],
    participantNames: { [BOB_UID]: "Bob", [EVE_UID]: "Eve" },
    participantAvatars: {},
    unreadCounts: { [BOB_UID]: 2, [EVE_UID]: 1 },
    adminUids: [],
    groupName: "Grupo Renomeado",  // NÃO permitido
    updatedAt: new Date(Date.now() - 1000)
  }));
});

test("Grupo legado: participante NÃO pode remover outro membro", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const legacyGroupId = "legacy_group_456";
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await context.firestore().collection("conversations").doc(legacyGroupId).set({
      participantUids: [ALICE_UID, BOB_UID, EVE_UID],
      participantNames: { [ALICE_UID]: "Alice", [BOB_UID]: "Bob", [EVE_UID]: "Eve" },
      participantAvatars: {},
      unreadCounts: { [ALICE_UID]: 0, [BOB_UID]: 2, [EVE_UID]: 1 },
      isGroup: true,
      groupName: "Grupo Legado",
      createdBy: "",
      adminUids: [],
      lastMessage: "msg",
      lastMessageType: "TEXT",
      lastMessageSenderId: ALICE_UID,
      lastMessageAt: new Date(Date.now() - 2000),
      typingUserIds: [],
      createdAt: new Date(Date.now() - 10000),
      updatedAt: new Date(Date.now() - 2000)
    });
  });
  
  // Alice tenta remover Eve (NÃO permitido)
  await assertFails(aliceDb.collection("conversations").doc(legacyGroupId).update({
    participantUids: [ALICE_UID, BOB_UID],  // removeu eve, mas alice continua
    participantNames: { [ALICE_UID]: "Alice", [BOB_UID]: "Bob" },
    participantAvatars: {},
    unreadCounts: { [ALICE_UID]: 0, [BOB_UID]: 2 },
    adminUids: [],
    updatedAt: new Date(Date.now() - 1000)
  }));
});

test("Grupo legado: NÃO participante NÃO pode 'sair'", async () => {
  const eveDb = testEnv.authenticatedContext(EVE_UID).firestore();
  const legacyGroupId = "legacy_group_567";
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await context.firestore().collection("conversations").doc(legacyGroupId).set({
      participantUids: [ALICE_UID, BOB_UID],  // eve NÃO é participante
      participantNames: { [ALICE_UID]: "Alice", [BOB_UID]: "Bob" },
      participantAvatars: {},
      unreadCounts: { [ALICE_UID]: 0, [BOB_UID]: 2 },
      isGroup: true,
      groupName: "Grupo Legado",
      createdBy: "",
      adminUids: [],
      lastMessage: "msg",
      lastMessageType: "TEXT",
      lastMessageSenderId: ALICE_UID,
      lastMessageAt: new Date(Date.now() - 2000),
      typingUserIds: [],
      createdAt: new Date(Date.now() - 10000),
      updatedAt: new Date(Date.now() - 2000)
    });
  });
  
  // Eve (não participante) não pode modificar
  await assertFails(eveDb.collection("conversations").doc(legacyGroupId).update({
    participantUids: [ALICE_UID],  // tentou remover bob
    participantNames: { [ALICE_UID]: "Alice" },
    participantAvatars: {},
    unreadCounts: { [ALICE_UID]: 0 },
    adminUids: [],
    updatedAt: new Date(Date.now() - 1000)
  }));
});

test("Grupo moderno: membro NÃO pode usar caminho de saída legado", async () => {
  const eveDb = testEnv.authenticatedContext(EVE_UID).firestore();
  const modernGroupId = "modern_group_678";
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await context.firestore().collection("conversations").doc(modernGroupId).set({
      participantUids: [ALICE_UID, BOB_UID, EVE_UID],
      participantNames: { [ALICE_UID]: "Alice", [BOB_UID]: "Bob", [EVE_UID]: "Eve" },
      participantAvatars: {},
      unreadCounts: { [ALICE_UID]: 0, [BOB_UID]: 2, [EVE_UID]: 0 },
      isGroup: true,
      groupName: "Grupo Moderno",
      createdBy: ALICE_UID,  // moderno
      adminUids: [ALICE_UID, BOB_UID],  // moderno
      lastMessage: "msg",
      lastMessageType: "TEXT",
      lastMessageSenderId: ALICE_UID,
      lastMessageAt: new Date(Date.now() - 2000),
      typingUserIds: [],
      createdAt: new Date(Date.now() - 10000),
      updatedAt: new Date(Date.now() - 2000)
    });
  });
  
  // Eve (não admin) tenta sair sem preservar adminUids corretamente (NÃO permitido)
  await assertFails(eveDb.collection("conversations").doc(modernGroupId).update({
    participantUids: [ALICE_UID, BOB_UID],
    participantNames: { [ALICE_UID]: "Alice", [BOB_UID]: "Bob" },
    participantAvatars: {},
    unreadCounts: { [ALICE_UID]: 0, [BOB_UID]: 2 },
    adminUids: [],  // Tentando esvaziar adminUids - NÃO permitido
    updatedAt: new Date(Date.now() - 1000)
  }));
});

test("Grupo moderno: último admin deve transferir antes de sair", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const modernGroupId = "modern_group_789";
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await context.firestore().collection("conversations").doc(modernGroupId).set({
      participantUids: [ALICE_UID, BOB_UID, EVE_UID],
      participantNames: { [ALICE_UID]: "Alice", [BOB_UID]: "Bob", [EVE_UID]: "Eve" },
      participantAvatars: {},
      unreadCounts: { [ALICE_UID]: 0, [BOB_UID]: 2, [EVE_UID]: 1 },
      isGroup: true,
      groupName: "Grupo Moderno",
      createdBy: ALICE_UID,
      adminUids: [ALICE_UID],  // alice é o único admin
      lastMessage: "msg",
      lastMessageType: "TEXT",
      lastMessageSenderId: ALICE_UID,
      lastMessageAt: new Date(Date.now() - 2000),
      typingUserIds: [],
      createdAt: new Date(Date.now() - 10000),
      updatedAt: new Date(Date.now() - 2000)
    });
  });
  
  // Alice (último admin) sai E transfere admin para bob
  await assertSucceeds(aliceDb.collection("conversations").doc(modernGroupId).update({
    participantUids: [BOB_UID, EVE_UID],
    participantNames: { [BOB_UID]: "Bob", [EVE_UID]: "Eve" },
    participantAvatars: {},
    unreadCounts: { [BOB_UID]: 2, [EVE_UID]: 1 },
    adminUids: [BOB_UID],  // transferiu para bob
    updatedAt: new Date(Date.now() - 1000)
  }));
});

test("Grupo legado SEM createdBy e adminUids ausentes: saída legítima OK e abusos FALHAM", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const outsiderDb = testEnv.authenticatedContext("outsider_uid_999").firestore();
  const groupId = "legacy_missing_admin_fields_1";

  await testEnv.withSecurityRulesDisabled(async (context) => {
    await context.firestore().collection("conversations").doc(groupId).set({
      participantUids: [ALICE_UID, BOB_UID, EVE_UID],
      participantNames: { [ALICE_UID]: "Alice", [BOB_UID]: "Bob", [EVE_UID]: "Eve" },
      participantAvatars: {},
      unreadCounts: { [ALICE_UID]: 0, [BOB_UID]: 1, [EVE_UID]: 1 },
      isGroup: true,
      groupName: "Legado Sem Metadados",
      lastMessage: "msg",
      lastMessageType: "TEXT",
      lastMessageSenderId: ALICE_UID,
      lastMessageAt: new Date(Date.now() - 2000),
      typingUserIds: [],
      createdAt: new Date(Date.now() - 10000),
      updatedAt: new Date(Date.now() - 2000),
    });
  });

  // Sair alterando adminUids falha
  await assertFails(aliceDb.collection("conversations").doc(groupId).update({
    participantUids: [BOB_UID, EVE_UID],
    participantNames: { [BOB_UID]: "Bob", [EVE_UID]: "Eve" },
    participantAvatars: {},
    unreadCounts: { [BOB_UID]: 1, [EVE_UID]: 1 },
    adminUids: [BOB_UID],
    updatedAt: new Date(Date.now() - 1500),
  }));

  // Sair alterando groupName falha
  await assertFails(aliceDb.collection("conversations").doc(groupId).update({
    participantUids: [BOB_UID, EVE_UID],
    participantNames: { [BOB_UID]: "Bob", [EVE_UID]: "Eve" },
    participantAvatars: {},
    unreadCounts: { [BOB_UID]: 1, [EVE_UID]: 1 },
    groupName: "Renomeado",
    updatedAt: new Date(Date.now() - 1400),
  }));

  // Remover outro participante falha
  await assertFails(bobDb.collection("conversations").doc(groupId).update({
    participantUids: [ALICE_UID, BOB_UID],
    participantNames: { [ALICE_UID]: "Alice", [BOB_UID]: "Bob" },
    participantAvatars: {},
    unreadCounts: { [ALICE_UID]: 0, [BOB_UID]: 1 },
    updatedAt: new Date(Date.now() - 1300),
  }));

  // Não participante falha
  await assertFails(outsiderDb.collection("conversations").doc(groupId).update({
    participantUids: [ALICE_UID, BOB_UID, EVE_UID],
    participantNames: { [ALICE_UID]: "Alice", [BOB_UID]: "Bob", [EVE_UID]: "Eve" },
    participantAvatars: {},
    unreadCounts: { [ALICE_UID]: 0, [BOB_UID]: 1, [EVE_UID]: 1 },
    updatedAt: new Date(Date.now() - 1200),
  }));

  // Saída legítima OK
  await assertSucceeds(aliceDb.collection("conversations").doc(groupId).update({
    participantUids: [BOB_UID, EVE_UID],
    participantNames: { [BOB_UID]: "Bob", [EVE_UID]: "Eve" },
    participantAvatars: {},
    unreadCounts: { [BOB_UID]: 1, [EVE_UID]: 1 },
    updatedAt: new Date(Date.now() - 1000),
  }));
});

test("Grupo legado SEM isGroup com groupName: saída legítima OK e abusos FALHAM", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const outsiderDb = testEnv.authenticatedContext("outsider_uid_999").firestore();
  const groupId = "legacy_without_isgroup_1";

  await testEnv.withSecurityRulesDisabled(async (context) => {
    await context.firestore().collection("conversations").doc(groupId).set({
      participantUids: [ALICE_UID, BOB_UID, EVE_UID],
      participantNames: { [ALICE_UID]: "Alice", [BOB_UID]: "Bob", [EVE_UID]: "Eve" },
      participantAvatars: {},
      unreadCounts: { [ALICE_UID]: 0, [BOB_UID]: 1, [EVE_UID]: 1 },
      groupName: "Legado Sem isGroup",
      lastMessage: "msg",
      lastMessageType: "TEXT",
      lastMessageSenderId: ALICE_UID,
      lastMessageAt: new Date(Date.now() - 2000),
      typingUserIds: [],
      createdAt: new Date(Date.now() - 10000),
      updatedAt: new Date(Date.now() - 2000),
    });
  });

  await assertFails(aliceDb.collection("conversations").doc(groupId).update({
    participantUids: [BOB_UID, EVE_UID],
    participantNames: { [BOB_UID]: "Bob", [EVE_UID]: "Eve" },
    participantAvatars: {},
    unreadCounts: { [BOB_UID]: 1, [EVE_UID]: 1 },
    adminUids: [BOB_UID],
    updatedAt: new Date(Date.now() - 1500),
  }));

  await assertFails(aliceDb.collection("conversations").doc(groupId).update({
    participantUids: [BOB_UID, EVE_UID],
    participantNames: { [BOB_UID]: "Bob", [EVE_UID]: "Eve" },
    participantAvatars: {},
    unreadCounts: { [BOB_UID]: 1, [EVE_UID]: 1 },
    groupName: "Renomeado",
    updatedAt: new Date(Date.now() - 1400),
  }));

  await assertFails(bobDb.collection("conversations").doc(groupId).update({
    participantUids: [ALICE_UID, BOB_UID],
    participantNames: { [ALICE_UID]: "Alice", [BOB_UID]: "Bob" },
    participantAvatars: {},
    unreadCounts: { [ALICE_UID]: 0, [BOB_UID]: 1 },
    updatedAt: new Date(Date.now() - 1300),
  }));

  await assertFails(outsiderDb.collection("conversations").doc(groupId).update({
    participantUids: [ALICE_UID, BOB_UID, EVE_UID],
    participantNames: { [ALICE_UID]: "Alice", [BOB_UID]: "Bob", [EVE_UID]: "Eve" },
    participantAvatars: {},
    unreadCounts: { [ALICE_UID]: 0, [BOB_UID]: 1, [EVE_UID]: 1 },
    updatedAt: new Date(Date.now() - 1200),
  }));

  await assertSucceeds(aliceDb.collection("conversations").doc(groupId).update({
    participantUids: [BOB_UID, EVE_UID],
    participantNames: { [BOB_UID]: "Bob", [EVE_UID]: "Eve" },
    participantAvatars: {},
    unreadCounts: { [BOB_UID]: 1, [EVE_UID]: 1 },
    updatedAt: new Date(Date.now() - 1000),
  }));
});

