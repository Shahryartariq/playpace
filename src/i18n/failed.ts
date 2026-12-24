import type { Locale } from './config';

export interface FailedText {
  h1: string;
  text: string;
  retry: string;
}

/**
 * Shown when a page, or part of one, breaks or can't load. Kept apart from the dictionaries because
 * error pages run in the browser without the server's help, so every language has to be at hand.
 */
export const failed: Record<Locale, FailedText> = {
  en: {
    h1: 'Something went wrong',
    text: 'This part of the page couldn’t load. Check your connection and try again.',
    retry: 'Try again',
  },
  es: {
    h1: 'Algo salió mal',
    text: 'No se pudo cargar esta parte de la página. Comprueba tu conexión e inténtalo de nuevo.',
    retry: 'Intentar de nuevo',
  },
  pt: {
    h1: 'Algo deu errado',
    text: 'Não foi possível carregar esta parte da página. Verifique sua conexão e tente de novo.',
    retry: 'Tentar de novo',
  },
  fr: {
    h1: 'Un problème est survenu',
    text: 'Cette partie de la page n’a pas pu se charger. Vérifiez votre connexion, puis réessayez.',
    retry: 'Réessayer',
  },
  de: {
    h1: 'Etwas ist schiefgelaufen',
    text: 'Dieser Teil der Seite konnte nicht geladen werden. Prüfe deine Verbindung und versuch es noch einmal.',
    retry: 'Noch einmal versuchen',
  },
  ru: {
    h1: 'Что-то пошло не так',
    text: 'Эта часть страницы не загрузилась. Проверьте подключение и попробуйте снова.',
    retry: 'Попробовать снова',
  },
  tr: {
    h1: 'Bir sorun oluştu',
    text: 'Sayfanın bu bölümü yüklenemedi. Bağlantınızı kontrol edip tekrar deneyin.',
    retry: 'Tekrar dene',
  },
  id: {
    h1: 'Terjadi masalah',
    text: 'Bagian halaman ini tidak bisa dimuat. Periksa koneksi Anda, lalu coba lagi.',
    retry: 'Coba lagi',
  },
  hi: {
    h1: 'कुछ गड़बड़ हो गई',
    text: 'पेज का यह हिस्सा लोड नहीं हो सका। अपना कनेक्शन जांचें और फिर से कोशिश करें।',
    retry: 'फिर से कोशिश करें',
  },
  ur: {
    h1: 'کچھ غلط ہو گیا',
    text: 'صفحے کا یہ حصہ لوڈ نہیں ہو سکا۔ اپنا کنکشن چیک کریں اور دوبارہ کوشش کریں۔',
    retry: 'دوبارہ کوشش کریں',
  },
  ar: {
    h1: 'حدث خطأ ما',
    text: 'تعذّر تحميل هذا الجزء من الصفحة. تحقّق من اتصالك ثم حاول مرة أخرى.',
    retry: 'حاول مرة أخرى',
  },
  ja: {
    h1: '問題が発生しました',
    text: 'ページのこの部分を読み込めませんでした。接続を確認して、もう一度お試しください。',
    retry: 'もう一度試す',
  },
};
