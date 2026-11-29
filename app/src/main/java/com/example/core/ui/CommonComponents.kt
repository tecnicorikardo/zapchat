package com.example.core.ui

import android.graphics.BitmapFactory
import android.util.Base64
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.DoneAll
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.example.core.model.MessageStatus
import com.example.ui.theme.MintSecondary
import com.example.ui.theme.SkyReadBlue
import com.google.firebase.Timestamp
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

@Composable
fun UserAvatar(
    name: String,
    avatarUrl: String?,
    size: Dp = 48.dp,
    isOnline: Boolean = false,
    showOnlineBadge: Boolean = false,
    modifier: Modifier = Modifier
) {
    val initial = remember(name) {
        name.trim().firstOrNull()?.uppercaseChar()?.toString() ?: "Z"
    }
    Box(modifier = modifier.size(size)) {
        Surface(
            shape = CircleShape,
            color = MaterialTheme.colorScheme.primaryContainer,
            modifier = Modifier
                .fillMaxSize()
                .clip(CircleShape)
        ) {
            when {
                !avatarUrl.isNullOrBlank() && avatarUrl.startsWith("data:image") -> {
                    val bitmap = remember(avatarUrl) {
                        try {
                            val base64Part = avatarUrl.substringAfter("base64,", "")
                            val bytes = Base64.decode(base64Part, Base64.DEFAULT)
                            BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap()
                        } catch (_: Exception) {
                            null
                        }
                    }
                    if (bitmap != null) {
                        Image(
                            bitmap = bitmap,
                            contentDescription = "Foto de $name",
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.fillMaxSize()
                        )
                    } else {
                        InitialPlaceholder(initial)
                    }
                }
                !avatarUrl.isNullOrBlank() -> {
                    AsyncImage(
                        model = avatarUrl,
                        contentDescription = "Foto de $name",
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize()
                    )
                }
                else -> {
                    InitialPlaceholder(initial)
                }
            }
        }

        if (showOnlineBadge && isOnline) {
            Box(
                modifier = Modifier
                    .size(13.dp)
                    .align(Alignment.BottomEnd)
                    .clip(CircleShape)
                    .background(MintSecondary)
                    .border(2.dp, MaterialTheme.colorScheme.surface, CircleShape)
            )
        }
    }
}

@Composable
private fun InitialPlaceholder(initial: String) {
    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier.fillMaxSize()
    ) {
        Text(
            text = initial,
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.Bold,
            color = MaterialTheme.colorScheme.onPrimaryContainer
        )
    }
}

@Composable
fun MessageStatusIcon(
    status: MessageStatus,
    tintDefault: Color = MaterialTheme.colorScheme.onSurfaceVariant,
    modifier: Modifier = Modifier
) {
    when (status) {
        MessageStatus.SENT -> Icon(
            imageVector = Icons.Filled.Check,
            contentDescription = "Enviada",
            tint = tintDefault,
            modifier = modifier.size(16.dp)
        )
        MessageStatus.DELIVERED -> Icon(
            imageVector = Icons.Filled.DoneAll,
            contentDescription = "Entregue",
            tint = tintDefault,
            modifier = modifier.size(16.dp)
        )
        MessageStatus.READ -> Icon(
            imageVector = Icons.Filled.DoneAll,
            contentDescription = "Lida",
            tint = SkyReadBlue,
            modifier = modifier.size(16.dp)
        )
    }
}

object ChatDateFormat {
    private val localePtBr = Locale("pt", "BR")
    private val timeFmt = SimpleDateFormat("HH:mm", localePtBr)
    private val dateFmt = SimpleDateFormat("dd/MM/yyyy", localePtBr)
    private val dayHeaderFmt = SimpleDateFormat("d 'de' MMMM", localePtBr)

    fun formatTime(timestamp: Timestamp?): String {
        val date = timestamp?.toDate() ?: return ""
        return timeFmt.format(date)
    }

    fun formatConversationDate(timestamp: Timestamp?): String {
        val date = timestamp?.toDate() ?: return ""
        return when {
            isSameDay(date, Date()) -> timeFmt.format(date)
            isYesterday(date) -> "Ontem"
            else -> dateFmt.format(date)
        }
    }

    fun formatDayHeader(timestamp: Timestamp?): String {
        val date = timestamp?.toDate() ?: return "Hoje"
        return when {
            isSameDay(date, Date()) -> "Hoje"
            isYesterday(date) -> "Ontem"
            else -> dayHeaderFmt.format(date)
        }
    }

    fun formatLastSeen(timestamp: Timestamp?): String {
        val date = timestamp?.toDate() ?: return "visto recentemente"
        return when {
            isSameDay(date, Date()) -> "visto por último hoje às ${timeFmt.format(date)}"
            isYesterday(date) -> "visto por último ontem às ${timeFmt.format(date)}"
            else -> "visto por último em ${dateFmt.format(date)}"
        }
    }

    fun dayKey(timestamp: Timestamp?): String {
        val date = timestamp?.toDate() ?: Date()
        return dateFmt.format(date)
    }

    private fun isSameDay(a: Date, b: Date): Boolean {
        val calA = Calendar.getInstance().apply { time = a }
        val calB = Calendar.getInstance().apply { time = b }
        return calA.get(Calendar.YEAR) == calB.get(Calendar.YEAR) &&
            calA.get(Calendar.DAY_OF_YEAR) == calB.get(Calendar.DAY_OF_YEAR)
    }

    private fun isYesterday(date: Date): Boolean {
        val yesterday = Calendar.getInstance().apply { add(Calendar.DAY_OF_YEAR, -1) }
        val cal = Calendar.getInstance().apply { time = date }
        return cal.get(Calendar.YEAR) == yesterday.get(Calendar.YEAR) &&
            cal.get(Calendar.DAY_OF_YEAR) == yesterday.get(Calendar.DAY_OF_YEAR)
    }
}
