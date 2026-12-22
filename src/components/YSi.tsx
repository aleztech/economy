import { useMemo } from 'react'
import { useStore } from '../lib/store'
import { escenario, supuestosDe } from '../lib/supuestos'
import type { Supuestos } from '../lib/types'
import { eur, etiquetaMesLarga, pct } from '../lib/format'
import { Badge, Card, Field, NumberInput, Section, Segmented, Toggle } from './ui'

/** What-if panel for the house: saved with the data, but it never changes the real figures. */
export default function YSi() {
  const { estado, set } = useStore()
  const s = useMemo(() => supuestosDe(estado), [estado])
  const x = useMemo(() => escenario(estado, s), [estado, s])
  if (!x) return null
  const up = (p: Partial<Supuestos>) => set((e) => ({ ...e, supuestos: { ...supuestosDe(e), ...p } }))
  const { plan } = x
  const llega = plan.falta < 1
  return (
    <Section title="¿Y si…?" hint="Prueba tu plan. Se guarda lo que elijas, pero no cambia tus datos ni el resto del Resumen.">
      <Card className="flex flex-col gap-5 p-4 md:p-5">
        <div className="flex flex-col gap-1">
          <span className={`num text-[26px] leading-tight font-semibold ${llega ? 'text-good' : 'text-bad'}`}>{llega ? `Llegas, sobran ${eur(plan.sobraFinal)}` : `Faltan ${eur(plan.falta)}`}</span>
          <span className="text-[13px] text-muted">
            {llega
              ? `El momento más justo es ${etiquetaMesLarga(plan.mesMinimo)}, con ${eur(plan.margenMinimo)}.`
              : `El peor momento es ${etiquetaMesLarga(plan.mesFalta)}.`}{' '}
            Contando con vender los fondos disponibles, sin sus impuestos.
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Field label="Ahorro al mes">
            <NumberInput id="ysi-ahorro" value={s.ahorro} onChange={(n) => up({ ahorro: n })} />
          </Field>
          {Object.entries(s.febrero).map(([y, v]) => (
            <Field key={y} label={`Cobro en febrero de ${y}`}>
              <NumberInput id={`ysi-feb-${y}`} value={v} onChange={(n) => up({ febrero: { ...s.febrero, [y]: n } })} />
            </Field>
          ))}
          <Field label="Precio de la casa, sin IVA">
            <NumberInput id="ysi-precio" value={s.precio} onChange={(n) => up({ precio: n })} />
          </Field>
          <Field label="Interés de la hipoteca">
            <NumberInput id="ysi-tipo" suffix="%" value={s.tipo} onChange={(n) => up({ tipo: n })} />
          </Field>
          <Field label="Plazo, en años">
            <NumberInput id="ysi-plazo" suffix="" value={s.plazo} onChange={(n) => n >= 1 && up({ plazo: n })} />
          </Field>
        </div>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <span className="flex items-center gap-2 text-[13px]">
            Hipoteca
            <Segmented value={String(s.hipotecaPct)} options={['70', '75', '80'].map((v) => ({ value: v, label: `${v} %` }))} onChange={(v) => up({ hipotecaPct: Number(v) })} />
          </span>
          {x.bien && <Toggle checked={s.venderBien} onChange={(v) => up({ venderBien: v })} label={`Vender ${x.bien.nombre}`} />}
          {x.hayPrestamo && <Toggle checked={s.cancelarPrestamo} onChange={(v) => up({ cancelarPrestamo: v })} label="Cancelar el préstamo vendiendo la cartera" />}
        </div>

        <div className="flex flex-col gap-1.5 border-t border-line pt-4 text-[13.5px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Hipoteca de {eur(x.hipoteca)}: <span className="num font-medium">{eur(x.cuota)}</span> al mes
            </span>
            <Badge tone={x.esfuerzo <= 0.35 ? 'good' : x.esfuerzo <= 0.4 ? 'warn' : 'bad'}>{pct(x.esfuerzo)} de tu nómina</Badge>
          </div>
          <span className="text-[12.5px] text-muted">
            Con los préstamos que sigas pagando. {x.esfuerzoPension != null && `Si el banco suma la pensión de alimentos, ${pct(x.esfuerzoPension)}. `}Los bancos suelen pedir un 35 % como mucho. Terminarías de pagar con unos {x.edadFin} años.
          </span>
        </div>
      </Card>
    </Section>
  )
}
