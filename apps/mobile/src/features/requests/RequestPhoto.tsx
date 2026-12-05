import { Image, StyleSheet, View, type ImageStyle, type StyleProp } from 'react-native'

import { API_URL } from '@/api/config'
import { chatPhotoSource } from '@/features/chats/messages'
import { useSession } from '@/services'
import { colors } from '@/theme/tokens'

// The photo of the diagnosis attached to a request (screens 22b, 23a). It is read through the consultation
// with the token of the session; until it loads, or without a token, a dark block of the same size stands in.
export function RequestPhoto({ consultationId, style }: Props) {
  const accessToken = useSession((s) => s.accessToken)
  const source = chatPhotoSource(
    `/api/consultations/${consultationId}/diagnosis/photo`,
    API_URL,
    accessToken,
  )
  return source ? (
    <Image source={source} style={[styles.photo, style]} accessibilityIgnoresInvertColors />
  ) : (
    <View style={[styles.photo, style]} />
  )
}

type Props = { consultationId: string; style?: StyleProp<ImageStyle> }

const styles = StyleSheet.create({
  photo: { backgroundColor: colors.primaryDark },
})
