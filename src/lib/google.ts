import { SITE_URL, TARGET } from './config'

/** Abre a página de confirmação pelo Google (verificar.html) para este nonce.
 *  Web/iPad: na mesma aba (o botão "Voltar ao Órbita" traz de volta). Android: no navegador do sistema. */
export async function openVerifyPage(nonce: string) {
  if (TARGET === 'apk') {
    const url = `${SITE_URL}verificar.html?n=${nonce}`
    try {
      const { Browser } = await import('@capacitor/browser')
      await Browser.open({ url })
    } catch { window.open(url, '_blank') }
    return
  }
  location.href = `${location.origin}${import.meta.env.BASE_URL}verificar.html?n=${nonce}`
}
