import { zodResolver } from '@hookform/resolvers/zod'
import { Link, useRouter } from 'expo-router'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { AppText, BackHeader, Button, Screen } from '@/components/ui'
import { toFormFailure } from '@/features/auth/errors'
import { FormField } from '@/features/auth/FormField'
import { loginSchema, type LoginForm } from '@/features/auth/schemas'
import { useSession } from '@/services'
import { colors, fonts, spacing } from '@/theme/tokens'

export default function LoginScreen() {
  const { t } = useTranslation()
  const router = useRouter()
  const login = useSession((s) => s.login)
  const [formError, setFormError] = useState<string | null>(null)

  const { control, handleSubmit, setError, formState } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: { login: '', password: '' },
  })

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null)
    try {
      await login({ login: values.login.trim(), password: values.password })
    } catch (error) {
      const failure = toFormFailure(error)
      if (failure.field === 'login' || failure.field === 'password') {
        setError(failure.field, { message: failure.messageKey })
      } else {
        setFormError(t(failure.messageKey))
      }
    }
  })

  return (
    <Screen scroll>
      {router.canGoBack() ? (
        <BackHeader backLabel={t('common.back')} onBack={() => router.back()} />
      ) : null}
      <AppText variant="h1" color={colors.primaryDark} style={styles.title}>
        {t('auth.loginTitle')}
      </AppText>
      <AppText color={colors.textMuted}>{t('auth.loginHint')}</AppText>

      <View style={styles.form}>
        <FormField
          control={control}
          name="login"
          label={t('auth.login')}
          autoCapitalize="none"
          autoCorrect={false}
          textContentType="username"
          autoComplete="username"
        />
        <FormField
          control={control}
          name="password"
          label={t('auth.password')}
          secureTextEntry
          autoCapitalize="none"
          textContentType="password"
          autoComplete="current-password"
        />
        {formError ? (
          <AppText variant="small" color={colors.danger} accessibilityRole="alert">
            {formError}
          </AppText>
        ) : null}
        <Button label={t('auth.signIn')} onPress={onSubmit} loading={formState.isSubmitting} />
      </View>

      <View style={styles.footer}>
        <AppText variant="small" color={colors.textMuted}>
          {t('auth.noAccountText')}
        </AppText>
        <Link href="/register" style={styles.link}>
          <AppText variant="small" color={colors.primary} style={styles.linkText}>
            {t('auth.signUpLink')}
          </AppText>
        </Link>
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  title: { marginTop: spacing.lg },
  form: { gap: spacing.lg, marginTop: spacing.lg },
  // the sign-up line stays at the bottom of the screen, as in the frame
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: 'auto',
    paddingTop: spacing.xl,
  },
  link: { paddingVertical: spacing.md },
  linkText: { fontFamily: fonts.semibold },
})
