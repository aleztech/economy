import { useMemo } from 'react'
import { ArrowRight } from 'lucide-react'
import { useStore } from '../lib/store'
import { resumir, mensualMedio, cuadroPrestamo, aportMensual, planCasa } from '../lib/calc'
import { delMes } from '../lib/movimientos'
import { eur, etiquetaMesLarga } from '../lib/format'
import { Card, Progress, Section, Stat } from '../components/ui'
import ObjetivoCasa from '../components/ObjetivoCasa'
import type { Vista } from '../App'

/** Monthly budget: income − fixed expenses − savings goal = what is left to live on. */
export default function Resumen({ ir }: { ir: (v: Vista) => void }) {
  const { estado } = useStore()
  const a = estado.ajustes
  const r = useMemo(() => resumir(estado), [estado])
  const casa = useMemo(() => planCasa(estado), [estado])

  // With house payments, the plan sets the target and living expenses are capped by the budget.
  const objetivo = casa ? casa.ahorroMes : a.objetivoAhorro
  const ingresoMes = r.ingresoRecurrente
  const extrasAno = r.ingresoAnual - r.ingresoRecurrente * 12
  const disponible = ingresoMes - r.gastoFijoMes - r.aportMes - objetivo
  const presupuesto = r.gastoVariableMes
  const margen = disponible - presupuesto

  const fijos = useMemo(() => {
    const l = estado.gastos
      .filter((g) => g.fijo)
      .map((g) => ({
        nombre: g.nombre,
        nota:
          g.frecuencia !== 'mensual'
            ? `${eur(g.importe)} ${g.frecuencia}`
            : [g.desde && `desde ${etiquetaMesLarga(g.desde)}`, g.hasta && `hasta ${etiquetaMesLarga(g.hasta)}`].filter(Boolean).join(' · '),
        mes: mensualMedio(g, a.inicio),
      }))
    for (const p of estado.prestamos ?? []) {
      const c = cuadroPrestamo(p)
      if (c.fin >= a.inicio) l.push({ nombre: p.nombre, nota: `hasta ${etiquetaMesLarga(c.fin)}`, mes: c.cuotaInicial })
    }
    return l.filter((x) => x.mes > 0).sort((x, y) => y.mes - x.mes)
  }, [estado, a.inicio])
  const variables = useMemo(
    () =>
      estado.gastos
        .filter((g) => !g.fijo)
        .map((g) => ({ nombre: g.nombre, mes: mensualMedio(g, a.inicio) }))
        .filter((x) => x.mes > 0)
        .sort((x, y) => y.mes - x.mes),
    [estado.gastos, a.inicio],
  )
  const aportaciones = estado.aportaciones.filter((x) => (x.destino === 'fondos' || x.destino === 'pension') && aportMensual(x) > 0)

  const ym = new Date().toISOString().slice(0, 7)
  const mes = useMemo(() => delMes(estado.movimientos ?? [], ym), [estado.movimientos, ym])
  const ultimo = estado.movimientos?.length ? estado.movimientos[estado.movimientos.length - 1].fecha : null
  const pasado = mes.variable > disponible

  return (
    <div className="rise flex flex-col gap-8">
      {casa ? <ObjetivoCasa casa={casa} ir={ir} /> : <Card className="relative overflow-hidden border-0 p-5 md:p-6" style={{ background: 'linear-gradient(135deg, color-mix(in srgb, var(--accent) 92%, black) 0%, color-mix(in srgb, var(--accent) 70%, var(--c-in)) 100%)' }}>
        <div className="flex flex-col gap-1 text-white">
          <span className="text-[12px] font-medium tracking-wide text-white/75 uppercase">Para vivir cada mes, ahorrando {eur(objetivo)}</span>
          <span className="num text-[38px] leading-none font-semibold tracking-tight md:text-[44px]">{eur(disponible)}</span>
          <span className="mt-1 text-[13.5px] text-white/85">
            {disponible < 0
              ? `Tus fijos no dejan llegar al ahorro: te faltan ${eur(-disponible)} al mes.`
              : `Comida y todo lo variable tiene que caber aquí. Presupuestado ${eur(presupuesto)} · ${margen >= 0 ? `margen ${eur(margen)}` : `te pasas ${eur(-margen)}`}.`}
          </span>
        </div>
      </Card>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Ingresos / mes" value={eur(ingresoMes)} sub={extrasAno > 0 ? `+ ${eur(extrasAno)} de extras al año` : 'Nómina y otros mensuales'} />
        <Stat label="Gastos fijos / mes" value={eur(r.gastoFijoMes + r.aportMes)} sub={`${fijos.length + aportaciones.length} conceptos`} />
        <Stat label="Ahorro / mes" value={eur(objetivo)} sub={casa ? 'Con tu presupuesto de ahora' : 'A la cuenta remunerada'} tone="good" />
        <Stat label="Para vivir / mes" value={eur(disponible)} sub={casa ? 'Tu presupuesto de ahora' : `Presupuestado ${eur(presupuesto)}`} tone={disponible < 0 || margen < -1 ? 'bad' : undefined} />
      </div>

      <Section title={`Este mes · ${etiquetaMesLarga(ym)}`} hint="Lo gastado en comida y variables según los extractos importados. Los fijos (alquiler, pensión, suministros) no cuentan aquí.">
        <Card className="flex flex-col gap-3 p-4 md:p-5">
          {mes.n === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 text-[13.5px] text-muted">
              <span>{ultimo ? `Aún no hay movimientos de este mes. Último extracto: ${ultimo}.` : 'Aún no has importado extractos.'}</span>
              <button type="button" onClick={() => ir('recortes')} className="flex items-center gap-1 text-[13px] font-medium text-accent">
                Importar extracto <ArrowRight size={14} />
              </button>
            </div>
          ) : (
            <>
              <div className="flex items-baseline justify-between gap-3">
                <span className="num text-[24px] font-semibold">{eur(mes.variable)}</span>
                <span className={pasado ? 'text-[13px] font-medium text-bad' : 'text-[13px] text-muted'}>
                  {pasado ? `Te has pasado ${eur(mes.variable - disponible)}` : `Te quedan ${eur(disponible - mes.variable)} de ${eur(disponible)}`}
                </span>
              </div>
              <Progress value={mes.variable} max={Math.max(1, disponible)} tone={pasado ? 'bad' : mes.variable > disponible * 0.8 ? 'warn' : 'good'} />
              <ul className="mt-1 flex flex-col gap-1.5 text-[13.5px]">
                {mes.grupos.map((g) => (
                  <li key={g.grupo} className="flex justify-between gap-3">
                    <span className="truncate">{g.grupo}</span>
                    <span className="num shrink-0 text-muted">{eur(g.total)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
      </Section>

      <Section
        title="Gastos fijos"
        hint="Lo que pagas sí o sí cada mes (los anuales, prorrateados). Se editan en Gastos."
        action={
          <button type="button" onClick={() => ir('gastos')} className="flex items-center gap-1 text-[13px] font-medium text-accent">
            Editar <ArrowRight size={14} />
          </button>
        }
      >
        <Card className="p-0">
          <ul className="divide-y divide-line">
            {fijos.map((x) => (
              <li key={x.nombre} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13.5px]">
                <span className="min-w-0">
                  <span className="block truncate">{x.nombre}</span>
                  {x.nota && <span className="block text-[12px] text-muted">{x.nota}</span>}
                </span>
                <span className="num shrink-0">{eur(x.mes)}</span>
              </li>
            ))}
            {aportaciones.map((x) => (
              <li key={x.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13.5px]">
                <span className="min-w-0">
                  <span className="block truncate">{x.nombre}</span>
                  <span className="block text-[12px] text-muted">Aportación</span>
                </span>
                <span className="num shrink-0">{eur(aportMensual(x))}</span>
              </li>
            ))}
            <li className="flex justify-between gap-3 bg-surface-2 px-4 py-2.5 text-[13.5px] font-semibold">
              <span>Total</span>
              <span className="num">{eur(r.gastoFijoMes + r.aportMes)}</span>
            </li>
          </ul>
        </Card>
      </Section>

      <Section title="Presupuesto para vivir" hint={casa ? 'Lo que te permites al mes en comida y variables. Cada euro que gastes de más es un euro menos para la casa.' : `Lo que te permites al mes en comida y variables. Tiene que caber en ${eur(disponible)}.`}>
        <Card className="p-0">
          <ul className="divide-y divide-line">
            {variables.map((x) => (
              <li key={x.nombre} className="flex justify-between gap-3 px-4 py-2.5 text-[13.5px]">
                <span className="truncate">{x.nombre}</span>
                <span className="num shrink-0">{eur(x.mes)}</span>
              </li>
            ))}
            <li className="flex justify-between gap-3 bg-surface-2 px-4 py-2.5 text-[13.5px] font-semibold">
              <span>Total{casa ? '' : margen >= 0 ? ` · margen ${eur(margen)}` : ` · te pasas ${eur(-margen)}`}</span>
              <span className="num">{eur(presupuesto)}</span>
            </li>
          </ul>
        </Card>
      </Section>
    </div>
  )
}
