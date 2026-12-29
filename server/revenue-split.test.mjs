import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ACTIVE_WEB_PLAN_CODES,
  aggregateRevenueSplits,
  calculatePlanRevenueSplit,
  calculateRevenueSplit,
  getPlanScope,
  getVerbalShareBpsForPlan,
  isCouponApplicableToCheckoutTarget,
  isWebPlanCode,
} from './revenue-split.ts'

test('active web plan codes match the active offerings including private tutoring', () => {
  assert.deepEqual([...ACTIVE_WEB_PLAN_CODES], ['quant_6m', 'verbal_6m', 'combo_6m', 'private_tutoring'])
  assert.equal(isWebPlanCode('quant_6m'), true)
  assert.equal(isWebPlanCode('verbal_6m'), true)
  assert.equal(isWebPlanCode('combo_6m'), true)
  assert.equal(isWebPlanCode('private_tutoring'), true)
  assert.equal(isWebPlanCode('monthly'), false)
  assert.equal(isWebPlanCode('quarterly'), false)
  assert.equal(isWebPlanCode('semiannual'), false)
})

test('private tutoring plan (2500 SAR) allocates 100% to platform and 0% to verbal', () => {
  const split = calculatePlanRevenueSplit('private_tutoring', 250000)
  assert.equal(split.verbalShareBps, 0)
  assert.equal(split.platformShareBps, 10000)
  assert.equal(split.verbalShareMinor, 0)
  assert.equal(split.platformShareMinor, 250000)
  assert.equal(getPlanScope('private_tutoring'), 'quantitative')
})

test('quantitative standalone plan (119 SAR) allocates 100% to platform and 0% to verbal', () => {
  const split = calculatePlanRevenueSplit('quant_6m', 11900)
  assert.equal(split.verbalShareBps, 0)
  assert.equal(split.platformShareBps, 10000)
  assert.equal(split.verbalShareMinor, 0)
  assert.equal(split.platformShareMinor, 11900)
  assert.equal(split.verbalShareMinor + split.platformShareMinor, split.grossAmountMinor)
})

test('verbal standalone plan (بابا اللفظي - 119 SAR) allocates 50% verbal (59.50) and 50% platform (59.50)', () => {
  const split = calculatePlanRevenueSplit('verbal_6m', 11900)
  assert.equal(split.verbalShareBps, 5000)
  assert.equal(split.platformShareBps, 5000)
  assert.equal(split.verbalShareMinor, 5950)
  assert.equal(split.platformShareMinor, 5950)
  assert.equal(split.verbalShareMinor + split.platformShareMinor, split.grossAmountMinor)
})

test('combo plan (199 SAR) allocates 25% verbal (49.75) and 75% platform (149.25)', () => {
  const split = calculatePlanRevenueSplit('combo_6m', 19900)
  assert.equal(split.verbalShareBps, 2500)
  assert.equal(split.platformShareBps, 7500)
  assert.equal(split.verbalShareMinor, 4975)
  assert.equal(split.platformShareMinor, 14925)
  assert.equal(split.verbalShareMinor + split.platformShareMinor, split.grossAmountMinor)
})

test('discounted coupon amounts always sum back to exact net paid minor units without drift', () => {
  for (const discount of [0, 25, 50, 75, 100]) {
    for (const [planCode, originalMinor] of [
      ['quant_6m', 11900],
      ['verbal_6m', 11900],
      ['combo_6m', 19900],
    ]) {
      const netMinor = discount === 100
        ? 0
        : Math.max(1, Math.round((originalMinor * (100 - discount)) / 100))
      const split = calculatePlanRevenueSplit(planCode, netMinor)
      assert.equal(
        split.verbalShareMinor + split.platformShareMinor,
        netMinor,
        `mismatch for ${planCode} at ${discount}%`,
      )
      assert.ok(split.verbalShareMinor >= 0)
      assert.ok(split.platformShareMinor >= 0)
    }
  }
})

test('legacy plans default to quantitative scope and 0% verbal share', () => {
  for (const legacy of ['monthly', 'quarterly', 'semiannual', '', null, undefined]) {
    assert.equal(getPlanScope(legacy), 'quantitative')
    assert.equal(getVerbalShareBpsForPlan(legacy), 0)
  }
})

test('invalid negative amounts or out-of-range basis points throw RangeError', () => {
  assert.throws(() => calculateRevenueSplit(-1, 2500), RangeError)
  assert.throws(() => calculateRevenueSplit(100.5, 2500), RangeError)
  assert.throws(() => calculateRevenueSplit(10000, -1), RangeError)
  assert.throws(() => calculateRevenueSplit(10000, 10001), RangeError)
})

test('aggregateRevenueSplits computes exact totals per scope and overall', () => {
  const summary = aggregateRevenueSplits([
    {
      plan_code: 'quant_6m',
      plan_scope: 'quantitative',
      gross_display_minor: 11900,
      verbal_share_bps: 0,
      verbal_share_minor: 0,
      platform_share_minor: 11900,
    },
    {
      plan_code: 'verbal_6m',
      plan_scope: 'verbal',
      gross_display_minor: 11900,
      verbal_share_bps: 5000,
      verbal_share_minor: 5950,
      platform_share_minor: 5950,
    },
    {
      plan_code: 'combo_6m',
      plan_scope: 'combo',
      gross_display_minor: 19900,
      verbal_share_bps: 2500,
      verbal_share_minor: 4975,
      platform_share_minor: 14925,
    },
  ])

  assert.equal(summary.totalOrders, 3)
  assert.equal(summary.grossMinor, 43700)
  assert.equal(summary.verbalTotalMinor, 10925) // 59.50 + 49.75 = 109.25 SAR
  assert.equal(summary.platformTotalMinor, 32775) // 119 + 59.50 + 149.25 = 327.75 SAR
  assert.equal(summary.verbalTotalMinor + summary.platformTotalMinor, summary.grossMinor)
  assert.equal(summary.byScope.verbal.orders, 1)
  assert.equal(summary.byScope.combo.verbalMinor, 4975)
  assert.equal(summary.byScope.quantitative.platformMinor, 11900)
})

test('course-scoped discount codes work on their matching standalone plan (verbal/quant) and are blocked on combo or other track', () => {
  const quantId = '11111111-1111-1111-1111-111111111111'
  const verbalId = '22222222-2222-2222-2222-222222222222'
  const verbalPlan = { plan_scope: 'verbal', bundle_course_id: verbalId, secondary_course_id: null }
  const quantPlan = { plan_scope: 'quantitative', bundle_course_id: quantId, secondary_course_id: null }
  const comboPlan = { plan_scope: 'combo', bundle_course_id: quantId, secondary_course_id: verbalId }

  // Verbal-only coupon -> valid on verbal_6m and direct verbal course, rejected on quant_6m and combo_6m
  assert.equal(isCouponApplicableToCheckoutTarget({ appliesTo: 'course', targetCourseId: verbalId, courseId: verbalId, plan: verbalPlan }), true)
  assert.equal(isCouponApplicableToCheckoutTarget({ appliesTo: 'course', targetCourseId: verbalId, courseId: verbalId, plan: null }), true)
  assert.equal(isCouponApplicableToCheckoutTarget({ appliesTo: 'course', targetCourseId: verbalId, courseId: quantId, plan: quantPlan }), false)
  assert.equal(isCouponApplicableToCheckoutTarget({ appliesTo: 'course', targetCourseId: verbalId, courseId: quantId, plan: comboPlan }), false)

  // Quant-only coupon -> valid on quant_6m, rejected on verbal_6m and combo_6m
  assert.equal(isCouponApplicableToCheckoutTarget({ appliesTo: 'course', targetCourseId: quantId, courseId: quantId, plan: quantPlan }), true)
  assert.equal(isCouponApplicableToCheckoutTarget({ appliesTo: 'course', targetCourseId: quantId, courseId: verbalId, plan: verbalPlan }), false)
  assert.equal(isCouponApplicableToCheckoutTarget({ appliesTo: 'course', targetCourseId: quantId, courseId: quantId, plan: comboPlan }), false)

  // Platform coupon -> valid on all web plans, rejected on legacy direct course checkout
  assert.equal(isCouponApplicableToCheckoutTarget({ appliesTo: 'platform', targetCourseId: null, courseId: verbalId, plan: verbalPlan }), true)
  assert.equal(isCouponApplicableToCheckoutTarget({ appliesTo: 'platform', targetCourseId: null, courseId: quantId, plan: comboPlan }), true)
  assert.equal(isCouponApplicableToCheckoutTarget({ appliesTo: 'platform', targetCourseId: null, courseId: verbalId, plan: null }), false)
})
