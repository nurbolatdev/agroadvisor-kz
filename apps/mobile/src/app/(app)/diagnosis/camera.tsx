import { CameraView, useCameraPermissions } from 'expo-camera'
import * as ImagePicker from 'expo-image-picker'
import { Redirect, useRouter } from 'expo-router'
import { Image as ImageIcon, Leaf, X, Zap } from 'lucide-react-native'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Linking, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { AppText, Button, Screen } from '@/components/ui'
import {
  RoundButton,
  ShutterButton,
  SideButton,
  ViewfinderFrame,
} from '@/features/diagnosis/CameraControls'
import type { PickedPhoto } from '@/features/diagnosis/photo'
import { useDiagnosis } from '@/services'
import { colors, fonts, radii, sizes, spacing } from '@/theme/tokens'

// Screen 08, step 2: the camera with a frame, or a photo from the gallery.
export default function CameraScreen() {
  const { t } = useTranslation()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const crop = useDiagnosis((s) => s.crop)
  const setPhoto = useDiagnosis((s) => s.setPhoto)
  const [permission, requestPermission] = useCameraPermissions()
  const camera = useRef<CameraView>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [flash, setFlash] = useState(false)

  // The crop is chosen first; coming here without it (a restored screen) goes back.
  if (crop === null) return <Redirect href="/diagnosis" />
  const cropName = t(`diagnosis.crops.${crop}`)

  const analyze = (photo: PickedPhoto) => {
    setPhoto(photo)
    router.replace('/diagnosis/analysis')
  }

  const shoot = async () => {
    if (busy || !camera.current) return
    setBusy(true)
    setMessage(null)
    try {
      const picture = await camera.current.takePictureAsync({ exif: false })
      analyze({ uri: picture.uri, width: picture.width, height: picture.height })
    } catch {
      setMessage(t('diagnosis.errors.generic'))
    } finally {
      setBusy(false)
    }
  }

  const pickFromGallery = async () => {
    if (busy) return
    setBusy(true)
    setMessage(null)
    try {
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        exif: false,
        quality: 1,
      })
      if (!picked.canceled) {
        const asset = picked.assets[0]
        analyze({ uri: asset.uri, width: asset.width, height: asset.height })
      }
    } catch {
      // the gallery needs no permission on iOS 14+ and Android 13+, so a failure is not "denied"
      setMessage(t('diagnosis.errors.generic'))
    } finally {
      setBusy(false)
    }
  }

  if (permission === null) return <Screen>{null}</Screen>

  if (!permission.granted) {
    return (
      <Screen scroll>
        <AppText variant="h1" color={colors.primaryDark}>
          {t('diagnosis.camera.permissionTitle')}
        </AppText>
        <AppText color={colors.textMuted} style={styles.gap}>
          {t('diagnosis.camera.permissionText')}
        </AppText>
        <View style={styles.actions}>
          {permission.canAskAgain ? (
            <Button label={t('diagnosis.camera.allow')} onPress={() => void requestPermission()} />
          ) : (
            <Button
              label={t('diagnosis.camera.openSettings')}
              onPress={() => void Linking.openSettings()}
            />
          )}
          <Button
            label={t('diagnosis.camera.gallery')}
            variant="secondary"
            loading={busy}
            onPress={() => void pickFromGallery()}
          />
        </View>
        {message ? (
          <AppText
            color={colors.danger}
            style={styles.gap}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
          >
            {message}
          </AppText>
        ) : null}
      </Screen>
    )
  }

  return (
    <View style={styles.full}>
      <CameraView
        ref={camera}
        facing="back"
        flash={flash ? 'on' : 'off'}
        style={StyleSheet.absoluteFill}
      />
      {/* the frame and the two lines under it, a little above the middle of the screen */}
      <View pointerEvents="none" style={styles.frameWrap}>
        <ViewfinderFrame />
        <View style={styles.caption}>
          <AppText color={colors.white} style={styles.title}>
            {t('diagnosis.camera.title')}
          </AppText>
          <AppText variant="small" color={colors.white} style={styles.hint}>
            {t('diagnosis.camera.hint')}
          </AppText>
        </View>
      </View>
      <View style={[styles.top, { paddingTop: insets.top + spacing.sm }]}>
        <RoundButton icon={X} label={t('diagnosis.camera.close')} onPress={() => router.back()} />
        <View style={styles.cropPill}>
          <Leaf size={sizes.iconSm} color={colors.white} />
          <AppText variant="small" color={colors.white}>
            {t('diagnosis.camera.crop', { crop: cropName })}
          </AppText>
        </View>
        <RoundButton
          icon={Zap}
          label={t('diagnosis.camera.flash')}
          selected={flash}
          onPress={() => setFlash((on) => !on)}
        />
      </View>
      <View style={[styles.bottom, { paddingBottom: insets.bottom + spacing.lg }]}>
        {message ? (
          <AppText
            color={colors.white}
            style={styles.message}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
          >
            {message}
          </AppText>
        ) : null}
        <View style={styles.controls}>
          <View style={styles.leftCell}>
            <SideButton
              icon={ImageIcon}
              label={t('diagnosis.camera.galleryShort')}
              disabled={busy}
              onPress={() => void pickFromGallery()}
            />
          </View>
          <ShutterButton
            label={t('diagnosis.camera.shoot')}
            busy={busy}
            onPress={() => void shoot()}
          />
          {/* the frame has "Tips" here, and there is no screen for it: an empty cell of the same width keeps the shutter in the middle */}
          <View style={styles.rightCell} />
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  full: { flex: 1, backgroundColor: colors.primaryDark },
  gap: { marginTop: spacing.sm },
  actions: { marginTop: spacing.xl, gap: spacing.sm },
  // centred above the controls of the bottom, so the frame stands a little above the middle as in the frame
  frameWrap: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: sizes.shutter,
  },
  caption: {
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.xl,
    paddingHorizontal: spacing.xl,
  },
  // the lines lie on the live picture: a shadow keeps them readable on a bright scene
  title: {
    fontFamily: fonts.semibold,
    textAlign: 'center',
    textShadowColor: colors.glassDark,
    textShadowRadius: spacing.xs,
    textShadowOffset: { width: 0, height: 1 },
  },
  hint: {
    textAlign: 'center',
    textShadowColor: colors.glassDark,
    textShadowRadius: spacing.xs,
    textShadowOffset: { width: 0, height: 1 },
  },
  top: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cropPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    minHeight: sizes.controlCompact,
    borderRadius: radii.pill,
    backgroundColor: colors.glassDark,
  },
  bottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: spacing.xl,
    gap: spacing.md,
  },
  controls: { flexDirection: 'row', alignItems: 'center' },
  // two cells of equal width on both sides of the shutter, so it stays in the middle whatever the label
  leftCell: { flex: 1, alignItems: 'flex-start' },
  rightCell: { flex: 1 },
  // the error on a dark plate: it lies on the live picture
  message: {
    alignSelf: 'center',
    textAlign: 'center',
    overflow: 'hidden',
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.glassDark,
  },
})
