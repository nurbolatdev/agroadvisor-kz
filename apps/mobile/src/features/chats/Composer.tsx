import { Plus, Send } from 'lucide-react-native'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native'

import { CONSULTATION_TEXT_MAX } from '@/api/consultations'
import { Chip } from '@/components/ui'
import { colors, radii, sizes, spacing, typography } from '@/theme/tokens'

type Props = {
  disabled: boolean
  sending: boolean
  onSend: (text: string) => Promise<boolean>
  // no handler, no attach button (the answer line of the community has none)
  onAttach?: () => void
  // the person changed the text: an old error about the last send is no longer true
  onEdit: () => void
  // the defaults are the texts and the limit of the chat
  placeholder?: string
  sendLabel?: string
  maxLength?: number
  // ready sentences shown above the line (the agrochemist's "Ask for a photo"); a tap puts the text into the field
  quickReplies?: { label: string; text: string }[]
}

// The line at the bottom of the chat (screens 17, 17a): the attach button, the field and the send button.
// The text is cleared only when the message went, so a failed send does not lose what was typed.
export function Composer({
  disabled,
  sending,
  onSend,
  onAttach,
  onEdit,
  placeholder,
  sendLabel,
  maxLength = CONSULTATION_TEXT_MAX,
  quickReplies,
}: Props) {
  const { t } = useTranslation()
  const [text, setText] = useState('')
  const blocked = disabled || sending
  const hint = placeholder ?? t('chats.chat.placeholder')

  const send = async () => {
    if (blocked || text.trim() === '') return
    const sent = text
    // only what was sent is removed: what the person typed while the message was on its way stays
    if (await onSend(sent)) setText((now) => (now.startsWith(sent) ? now.slice(sent.length) : now))
  }

  return (
    <View>
      {quickReplies && quickReplies.length > 0 ? (
        <View style={styles.quick}>
          {quickReplies.map((reply) => (
            <Chip
              key={reply.label}
              label={reply.label}
              selected={false}
              onPress={() => {
                // not into a field that cannot be edited (the chat loads, a message is on its way)
                if (blocked) return
                // a ready sentence goes into the field, the person reads it and sends it; once, and within
                // the limit of a message
                setText((now) => {
                  if (now.includes(reply.text)) return now
                  const next = now.trim() === '' ? reply.text : `${now.trimEnd()} ${reply.text}`
                  return next.slice(0, maxLength)
                })
                onEdit()
              }}
            />
          ))}
        </View>
      ) : null}
      <View style={styles.bar}>
        {onAttach ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('chats.chat.attach')}
            disabled={blocked}
            hitSlop={spacing.sm}
            onPress={onAttach}
            style={styles.side}
          >
            <Plus size={sizes.icon} color={blocked ? colors.border : colors.textMuted} />
          </Pressable>
        ) : null}
        <TextInput
          accessibilityLabel={hint}
          value={text}
          onChangeText={(next) => {
            setText(next)
            onEdit()
          }}
          editable={!disabled}
          multiline
          maxLength={maxLength}
          placeholder={hint}
          placeholderTextColor={colors.textMuted}
          style={styles.input}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={sendLabel ?? t('chats.chat.send')}
          accessibilityState={{ disabled: blocked }}
          disabled={blocked}
          onPress={() => void send()}
          style={[styles.send, blocked && styles.sendOff]}
        >
          {sending ? (
            <ActivityIndicator color={colors.white} />
          ) : (
            <Send size={sizes.iconMd} color={colors.white} />
          )}
        </Pressable>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  quick: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingTop: spacing.sm },
  bar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  side: { width: sizes.touch, height: sizes.touch, alignItems: 'center', justifyContent: 'center' },
  input: {
    flex: 1,
    maxHeight: sizes.composerMax,
    minHeight: sizes.touch,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    color: colors.text,
    ...typography.body,
  },
  send: {
    width: sizes.touch,
    height: sizes.touch,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  sendOff: { opacity: 0.5 },
})
