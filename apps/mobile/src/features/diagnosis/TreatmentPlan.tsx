import { useRouter } from 'expo-router'
import { FlaskConical, MapPin, ShieldAlert } from 'lucide-react-native'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import type { Treatment } from '@/api/diseases'
import { AppText, Badge, Button } from '@/components/ui'
import { isFeatureEnabled } from '@/features/access/featureAccess'
import { TreatmentCard } from '@/features/diseases/TreatmentList'
import { methodSteps, splitMain } from '@/features/diseases/treatments'
import { colors, fonts, radii, sizes, spacing } from '@/theme/tokens'

// Frame 13: the plan of a confident diagnosis. The main treatment gets the card, the dosage tile and the
// numbered way of use; the other treatments of the reference follow as plain cards. The frame also has
// "Repeat" and "Until harvest" tiles and a type line ("systemic fungicide"): the reference has no such
// fields yet, so they are left out rather than invented.
export function TreatmentPlan({
  treatments,
  placeholder,
}: {
  treatments: readonly Treatment[]
  placeholder: boolean
}) {
  const { t } = useTranslation()
  const router = useRouter()
  const { main, others } = splitMain(treatments)
  const steps = methodSteps(main?.method)

  return (
    <>
      <View style={styles.body}>
        {main ? (
          <>
            <View style={styles.product}>
              <View style={styles.icon}>
                <FlaskConical size={sizes.icon} color={colors.primary} />
              </View>
              <View style={styles.productText}>
                <AppText variant="h2">{main.product}</AppText>
                {main.activeIngredient ? (
                  <AppText variant="small" color={colors.textMuted}>
                    {main.activeIngredient}
                  </AppText>
                ) : null}
              </View>
              <Badge label={t('diagnosis.treatment.main')} tone="success" />
            </View>

            {main.dosage ? (
              <View style={styles.tile}>
                <AppText variant="small">{t('diagnosis.treatment.dosage')}</AppText>
                <AppText variant="h2">{main.dosage}</AppText>
              </View>
            ) : null}

            {steps.length > 0 ? (
              <View style={styles.steps}>
                <AppText variant="h2">{t('diagnosis.treatment.steps')}</AppText>
                {steps.length === 1 ? (
                  // one step is a text, not a list of one
                  <AppText>{steps[0]}</AppText>
                ) : (
                  steps.map((step, index) => (
                    <View
                      key={`${index}-${step}`}
                      accessible
                      accessibilityLabel={`${index + 1}. ${step}`}
                      style={styles.step}
                    >
                      <View style={styles.number}>
                        <AppText variant="caption" color={colors.white}>
                          {index + 1}
                        </AppText>
                      </View>
                      <AppText style={styles.stepText}>{step}</AppText>
                    </View>
                  ))
                )}
              </View>
            ) : null}
          </>
        ) : (
          <AppText color={colors.textMuted}>{t('diagnosis.treatment.empty')}</AppText>
        )}

        <View style={styles.safety}>
          <ShieldAlert size={sizes.icon} color={colors.danger} />
          <View style={styles.safetyText}>
            <AppText variant="small" color={colors.danger}>
              <AppText variant="small" color={colors.danger} style={styles.bold}>
                {t('diagnosis.treatment.safetyLabel')}{' '}
              </AppText>
              {t('diagnosis.treatment.safety')}
            </AppText>
            {placeholder ? (
              <AppText variant="small" color={colors.danger}>
                {t('diagnosis.treatment.testModel')}
              </AppText>
            ) : null}
          </View>
        </View>

        {others.length > 0 ? (
          <View style={styles.others}>
            <AppText variant="h2">{t('diagnosis.treatment.others')}</AppText>
            {others.map((treatment, index) => (
              <TreatmentCard key={`${treatment.product}-${index}`} treatment={treatment} />
            ))}
          </View>
        ) : null}
      </View>

      {isFeatureEnabled('shops') ? (
        <View style={styles.footer}>
          <Button
            label={t('diagnosis.treatment.findShops')}
            icon={MapPin}
            onPress={() => router.push('/shops')}
          />
        </View>
      ) : null}
    </>
  )
}

const styles = StyleSheet.create({
  body: { gap: spacing.lg, marginTop: spacing.lg },
  product: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    backgroundColor: colors.white,
  },
  icon: {
    width: sizes.avatar,
    height: sizes.avatar,
    borderRadius: radii.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  productText: { flex: 1, gap: spacing.xs },
  tile: {
    gap: spacing.xs,
    padding: spacing.lg,
    borderRadius: radii.md,
    backgroundColor: colors.primarySoft,
  },
  steps: { gap: spacing.md },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  number: {
    width: sizes.stepMark,
    height: sizes.stepMark,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { flex: 1 },
  safety: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.md,
    backgroundColor: colors.dangerSoft,
  },
  safetyText: { flex: 1, gap: spacing.xs },
  bold: { fontFamily: fonts.bold },
  others: { gap: spacing.md },
  footer: { marginTop: 'auto', paddingTop: spacing.xl },
})
