import type { Plugin } from 'vite'

const pages = {
  courses: ['الكورسات المتاحة — شرح وتأسيس قدرات كمي ولفظي', 'دورة تأسيس قدرات كمي وتأسيس قدرات لفظي (بابا اللفظي) مع حل بنوك أسئلة قدرات كمي ولفظي واختبارات قدرات كمي ولفظي لمدة 6 أشهر.'],
  'courses/combo': ['الباكدج الشامل — بابا الكمي وبابا اللفظي معًا', 'اشترك في الباكدج الشامل لمدة 6 أشهر واحصل على كورس بابا الكمي وبابا اللفظي معًا مع 6 حصص مجانية وأكثر من 3000 سؤال وتدريب متكامل.'],
  about: ['عن المنصة', 'منصة قدرات المغربي — شرح قدرات كمي وشرح قدرات لفظي، تأسيس قدرات من الصفر، حل بنوك أسئلة واختبارات قدرات كمي ولفظي.'],
  contact: ['تواصل معنا', 'تواصل مع الدعم في منصة قدرات المغربي عبر البريد أو واتساب.'],
  privacy: ['سياسة الخصوصية', 'اطّلع على سياسة خصوصية منصة قدرات المغربي.'],
  terms: ['الشروط والأحكام', 'اطّلع على شروط استخدام منصة قدرات المغربي.'],
  refund: ['سياسة الاسترداد', 'اطّلع على سياسة استرداد المدفوعات في منصة قدرات المغربي.'],
  'account-deletion': ['حذف الحساب', 'تعرّف على طريقة حذف حساب قدرات المغربي من الموقع أو التطبيق.'],
} as const

export function publicPageMetadata(): Plugin {
  return {
    name: 'public-page-metadata',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const home = bundle['index.html']
      if (!home || home.type !== 'asset') this.error('Vite did not generate index.html for the public pages')
      const html = String(home.source)
      for (const [route, [heading, description]] of Object.entries(pages)) {
        const url = `https://www.qudratmaghrabi.com/${route}`
        const title = `${heading} | قدرات المغربي`
        const source = html
          .replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`)
          .replace(/(<link rel="canonical" href=")[^"]*/, `$1${url}`)
          .replace(/(<meta (?:name|property)="(?:description|og:description|twitter:description)" content=")[^"]*/g, `$1${description}`)
          .replace(/(<meta (?:name|property)="(?:og:title|twitter:title)" content=")[^"]*/g, `$1${title}`)
          .replace(/(<meta property="og:url" content=")[^"]*/, `$1${url}`)
        this.emitFile({ type: 'asset', fileName: `page-meta/${route}.html`, source })
      }
    },
  }
}
