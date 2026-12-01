import { supabase } from './supabase'

// إعدادات المنصة العامة (صف واحد في جدول platform_settings).
// أي فشل في القراءة بيرجع "الوضع الطبيعي" عشان عطل مؤقت في السيرفر
// ما يقفلش الموقع على الطلاب بالغلط.
export async function fetchMaintenanceMode(): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from('platform_settings')
      .select('maintenance_mode')
      .maybeSingle()
    if (error) return false
    return data?.maintenance_mode === true
  } catch {
    return false
  }
}

export async function setMaintenanceMode(enabled: boolean) {
  return supabase
    .from('platform_settings')
    .update({ maintenance_mode: enabled, updated_at: new Date().toISOString() })
    .eq('id', true).select('maintenance_mode').single()
}

export const PLATFORM_DETAILS_DEFAULT = {
  site_name: 'قدرات المغربي',
  site_description: 'منصة تعليمية متخصصة في إعداد طلاب الثانوية لاختبار القدرات الكمي.',
  support_email: 'qudrat.maghrabi.pro@gmail.com',
  support_whatsapp: '966548066321',
}

export type PlatformDetails = typeof PLATFORM_DETAILS_DEFAULT
const DETAILS_COLUMNS = 'site_name, site_description, support_email, support_whatsapp'

export function fetchPlatformDetails() {
  return supabase.from('platform_settings').select(DETAILS_COLUMNS).eq('id', true).single()
}

export function savePlatformDetails(details: PlatformDetails) {
  return supabase.from('platform_settings')
    .update({ ...details, updated_at: new Date().toISOString() })
    .eq('id', true).select(DETAILS_COLUMNS).single()
}
