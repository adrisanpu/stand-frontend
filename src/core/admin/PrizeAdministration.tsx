import SharedPrizeCatalog from './SharedPrizeCatalog'
import PrizeInventory from './PrizeInventory'
import { useState } from 'react'
import { getGeneralRedeemUrl } from '../lib/joinUrl'
import { useOperatorLanguage } from '../shell/operatorLanguage'
import QRCode from '../widgets/QRCode'
import { AdminIcon } from './AdminIcon'

export default function PrizeAdministration() {
  const [inventoryVersion, setInventoryVersion] = useState(0)
  const { t } = useOperatorLanguage()
  const redeemUrl = getGeneralRedeemUrl()
  return <>
    <section aria-label={t('Validador de premios', 'Prize validator')}
      className="admin-toolbar">
      <QRCode data={redeemUrl} size={80} margin={4}
        alt={t('QR validador de premios', 'Prize validator QR code')} className="shrink-0 !bg-white !p-1" />
      <div className="min-w-0 flex-1">
        <h2>{t('Validador de premios', 'Prize validator')}</h2>
        <p className="mt-1 text-sm text-textSub">{t('Escanea el QR para validar premios desde el móvil.', 'Scan the QR code to validate prizes on your phone.')}</p>
      </div>
      <a className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-white px-4 py-2 text-sm font-medium hover:bg-[#ffe4c4]"
        href={redeemUrl} target="_blank" rel="noopener noreferrer">
        {t('Abrir validador de premios', 'Open prize validator')}
        <AdminIcon name="open" className="h-4 w-4 shrink-0" />
      </a>
    </section>
    <SharedPrizeCatalog onSaved={() => setInventoryVersion(value => value + 1)}>
    {({ catalog, actions, add, editor, busy }) => <PrizeInventory catalogVersion={inventoryVersion}
      catalog={catalog} catalogActions={actions} catalogAdd={add} catalogEditor={editor} catalogBusy={busy} />}
    </SharedPrizeCatalog>
  </>
}
