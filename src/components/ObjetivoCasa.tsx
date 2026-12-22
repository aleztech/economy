import { useMemo, useState } from 'react'
import { ArrowRight, Check } from 'lucide-react'
import { useStore } from '../lib/store'
import { cerrarMes, valorTrasVentas, type PlanCasa } from '../lib/calc'
import { garantias } from '../lib/consejos'
import type { Estado } from '../lib/types'
import { eur, etiquetaMesLarga, sumarMeses } from '../lib/format'
import { Badge, Button, Card, Field, NumberInput, Progress, Section, Select, Stat } from './ui'
import Consejos from './Consejos'
import YSi from './YSi'
import type { Vista } from '../App'

const signo = (n: number) => `${n >= 0 ? '+' : '−'}${eur(Math.abs(n))}`

/** What to save each month for the house, how it is going and what is missing. */
export default function ObjetivoCasa({ casa, ir }: { casa: PlanCasa; ir: (v: Vista) => void }) {
  const { estado } = useStore()
  const [abierto, setAbierto] = useState(false)
  const faltaMes = casa.ahorroNecesario - casa.ahorroMes
  const llegas = casa.falta < 1
  const fueraDeNomina = casa.ahorroNecesario - casa.ahorroMaximo
  const cierres = estado.cierres ?? []
  const pignoradas = useMemo(() => garantias(estado), [estado])
  return (
    <>
      <Card className="relative overflow-hidden border-0 p-5 md:p-6" style={{ background: 'linear-gradient(135deg, color-mix(in srgb, var(--accent) 92%, black) 0%, color-mix(in srgb, var(--accent) 70%, var(--c-in)) 100%)' }}>
        <div className="flex flex-col gap-1 text-white">
          <span className="text-[12px] font-medium tracking-wide text-white/75 uppercase">{llegas ? 'Con tus datos de hoy llegas a la casa ahorrando cada mes' : 'Con tus datos de hoy, para la casa tienes que ahorrar cada mes'}</span>
          <span className="num text-[38px] leading-none font-semibold tracking-tight md:text-[44px]">{eur(casa.ahorroNecesario)}</span>
          <span className="mt-1 text-[13.5px] text-white/90">
            {llegas ? 'Con tu presupuesto de ahora cubres todos los pagos, vendiendo fondos cuando haga falta.' : `Con tu presupuesto ahorras ${eur(casa.ahorroMes)}. Te faltan ${eur(faltaMes)} al mes.`}
          </span>
          {!llegas && fueraDeNomina > 0 && (
            <span className="text-[13.5px] text-white/90">
              Tu nómina, pagados los fijos, deja {eur(casa.ahorroMaximo)} como máximo: al menos {eur(fueraDeNomina)} al mes tienen que venir de otro sitio.
            </span>
          )}
        </div>
      </Card>

      <YSi />

      <Section
        title="Cómo vas"
        hint="Al cerrar cada mes, apunta lo que tienes en la cuenta y lo que valen tus fondos. El ahorro necesario se recalcula solo."
        action={
          !abierto && (
            <Button className="h-9 shrink-0 px-3 whitespace-nowrap" onClick={() => setAbierto(true)}>
              Actualizar saldos
            </Button>
          )
        }
      >
        {abierto && <FormCierre onCerrar={() => setAbierto(false)} />}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Stat label="Pagado de la casa" value={eur(casa.pagado)} sub={`de ${eur(casa.total)}`} />
          <Stat label="Fondos que puedes vender" value={eur(casa.disponible)} sub="Antes de impuestos. La pensión no cuenta." />
          <Stat label={llegas ? 'Te falta' : 'Te falta en total'} value={eur(casa.falta)} sub={llegas ? 'Llegas a todos los pagos' : `En ${etiquetaMesLarga(casa.mesFalta)}, vendidos ya los fondos`} tone={llegas ? 'good' : 'bad'} />
        </div>
        {pignoradas.map(({ prestamo, activo, deuda, cubre }) => {
          const resto = activo.valor - deuda
          return (
            <Card key={prestamo.id} className="mt-3 flex flex-col gap-2 p-4 text-[13.5px]">
              <div className="flex items-start justify-between gap-3">
                <span className="font-medium">Cartera frente a préstamo</span>
                <Badge tone={resto >= 0 ? 'good' : 'warn'}>{resto >= 0 ? `Cubre la deuda: sobran ${eur(resto)}` : `Faltan ${eur(-resto)}`}</Badge>
              </div>
              <Progress value={activo.valor} max={deuda} tone={resto >= 0 ? 'good' : 'warn'} />
              <span className="text-[12.5px] text-muted">
                {activo.nombre} vale {eur(activo.valor)} y debes {eur(deuda)}.{cubre && ` Aunque la cartera no suba, se igualan en ${etiquetaMesLarga(cubre)}.`} Sin contar impuestos ni comisiones.
              </span>
            </Card>
          )
        })}
        {cierres.length > 0 && (
          <Card className="mt-3 p-0">
            <ul className="divide-y divide-line">
              {[...cierres].reverse().map((c) => {
                const dif = c.previsto == null ? null : c.efectivo - c.previsto
                return (
                  <li key={c.ym} className="flex items-start justify-between gap-3 px-4 py-2.5 text-[13.5px]">
                    <span className="min-w-0">
                      <span className="block">{etiquetaMesLarga(c.ym)}</span>
                      <span className="block text-[12px] text-muted">
                        Fondos {eur(c.disponible)} · Pensión {eur(c.pension)}
                        {c.ahorroNecesario != null && ` · Necesitabas ${eur(c.ahorroNecesario)}/mes`}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      <span className="num">{eur(c.efectivo)}</span>
                      {dif == null ? <Badge>Punto de partida</Badge> : <Badge tone={dif >= -1 ? 'good' : 'bad'}>{Math.abs(dif) < 1 ? 'Según lo previsto' : `${signo(dif)} sobre lo previsto`}</Badge>}
                    </span>
                  </li>
                )
              })}
            </ul>
          </Card>
        )}
      </Section>

      <Consejos />

      <Section
        title="Pagos de la casa"
        hint="Cuenta tu nómina, el bonus, Hacienda y tus gastos de ahora. Lo vendido de fondos es la suma desde el primer pago, no lo de cada uno."
        action={
          <button type="button" onClick={() => ir('prevision')} className="flex items-center gap-1 text-[13px] font-medium text-accent">
            Editar <ArrowRight size={14} />
          </button>
        }
      >
        <Card className="p-0">
          <ul className="divide-y divide-line">
            {casa.pagos.map((p) => (
              <li key={p.ev.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13.5px]">
                <span className="min-w-0">
                  <span className="block truncate">{p.ev.nombre}</span>
                  <span className="block text-[12px] text-muted">{etiquetaMesLarga(p.ev.fecha)}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <span className="num">{eur(p.ev.importe)}</span>
                  {p.pagado ? (
                    <Badge>
                      <Check size={12} /> Pagado
                    </Badge>
                  ) : p.falta >= 1 ? (
                    <Badge tone="bad">No llegas: faltan {eur(p.falta)}</Badge>
                  ) : p.deFondos >= 1 ? (
                    <Badge tone="warn">Llegas con {eur(p.deFondos)} vendidos de fondos</Badge>
                  ) : (
                    <Badge tone="good">Llegas: quedan {eur(p.despues)}</Badge>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </Section>
    </>
  )
}

/** Months that can be closed: from the one before the forecast starts up to the current one. */
function mesesCerrables(inicio: string): string[] {
  const d = new Date()
  const hoy = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  const l = [sumarMeses(inicio, -1)]
  while (l[l.length - 1] < hoy) l.push(sumarMeses(l[l.length - 1], 1))
  return l
}

function FormCierre({ onCerrar }: { onCerrar: () => void }) {
  const { estado, set } = useStore()
  const meses = useMemo(() => mesesCerrables(estado.ajustes.inicio), [estado.ajustes.inicio])
  const [ym, setYm] = useState(meses.length > 2 ? meses[meses.length - 2] : meses[meses.length - 1])
  const [valores, setValores] = useState<Record<string, number | undefined>>({})
  const cuentas = estado.activos.filter((x) => x.tipo === 'efectivo')
  const inversiones = estado.activos.filter((x) => x.tipo !== 'efectivo' && x.tipo !== 'bien')
  const sugerido = (x: Estado['activos'][number]) => Math.round(valorTrasVentas(estado, x, ym) * 100) / 100
  // Cash has no suggestion on purpose: the comparison is only worth something with the real balance.
  const listo = cuentas.length > 0 && cuentas.every((x) => valores[x.id] != null)
  const guardar = () => {
    const v = Object.fromEntries([...cuentas, ...inversiones].map((x) => [x.id, valores[x.id] ?? sugerido(x)]))
    set((e) => cerrarMes(e, ym, v))
    onCerrar()
  }
  const poner = (id: string) => (n: number | undefined) => setValores((v) => ({ ...v, [id]: n }))
  return (
    <Card className="mb-3 flex flex-col gap-4 p-4 md:p-5">
      <Field label="Saldos a final de">
        <Select id="cierre-mes" value={ym} onChange={(e) => setYm(e.target.value)}>
          {meses.map((m) => (
            <option key={m} value={m}>
              {etiquetaMesLarga(m)}
            </option>
          ))}
        </Select>
      </Field>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {cuentas.map((x) => (
          <Field key={x.id} label={x.nombre}>
            <NumberInput id={`cierre-${x.id}`} optional value={valores[x.id]} onChange={poner(x.id)} />
          </Field>
        ))}
        {inversiones.map((x) => (
          <Field key={`${x.id}-${ym}`} label={`${x.nombre}${x.liquido ? '' : ' (no cuenta para la casa)'}`}>
            <NumberInput id={`cierre-${x.id}`} value={valores[x.id] ?? sugerido(x)} onChange={poner(x.id)} />
          </Field>
        ))}
      </div>
      <p className="text-[12.5px] text-muted">Hazlo a final de mes, con la nómina cobrada y los pagos de ese mes hechos. La previsión sigue desde el mes siguiente.</p>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCerrar}>
          Cancelar
        </Button>
        <Button onClick={guardar} disabled={!listo}>
          Guardar
        </Button>
      </div>
    </Card>
  )
}
