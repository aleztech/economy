import { useMemo } from 'react'
import clsx from 'clsx'
import { CalendarClock, Check, Landmark, PiggyBank, Repeat, Scissors, TriangleAlert, TrendingUp, Wallet } from 'lucide-react'
import { planDeAccion, type TipoAccion } from '../lib/acciones'
import { useStore } from '../lib/store'
import { eur, etiquetaMesLarga } from '../lib/format'
import { Badge, Card, Stat } from './ui'

const ICONO: Record<TipoAccion, typeof Scissors> = {
  recorte: Scissors,
  automatizar: Repeat,
  colchon: Wallet,
  deuda: Landmark,
  inversion: TrendingUp,
  suscripcion: CalendarClock,
  aviso: TriangleAlert,
}

export function PlanAccion() {
  const { estado, set } = useStore()
  const p = useMemo(() => planDeAccion(estado), [estado])
  const hechas = new Set(estado.accionesHechas ?? [])
  const alternar = (id: string) =>
    set((e) => {
      const s = new Set(e.accionesHechas ?? [])
      const marcar = !s.has(id)
      if (marcar) s.add(id)
      else s.delete(id)
      // Un recorte hecho pasa a ser el gasto real: el importe baja al objetivo (y se puede deshacer).
      const accion = p.acciones.find((x) => x.id === id)
      const ids = new Set(accion?.tipo === 'recorte' ? accion.gastoIds ?? [] : [])
      const gastos = ids.size
        ? e.gastos.map((g) => {
            if (!ids.has(g.id) || g.objetivo == null) return g
            const f = g.frecuencia === 'mensual' ? 1 : g.frecuencia === 'trimestral' ? 3 : 12
            if (marcar && g.importeAntes == null) return { ...g, importeAntes: g.importe, importe: g.objetivo * f }
            if (!marcar && g.importeAntes != null) {
              const { importeAntes, ...resto } = g
              return { ...resto, importe: importeAntes }
            }
            return g
          })
        : e.gastos
      return { ...e, gastos, accionesHechas: [...s] }
    })
  const esHecha = (x: (typeof p.acciones)[number]) =>
    x.tipo === 'recorte' && x.gastoIds?.length ? x.gastoIds.every((id) => estado.gastos.find((g) => g.id === id)?.importeAntes != null) : hechas.has(x.id)
  const pendientes = p.acciones.filter((x) => !esHecha(x)).length

  const pendientesL = p.acciones.filter((x) => !esHecha(x))
  const hechasL = p.acciones.filter((x) => esHecha(x))
  const fila = (x: (typeof p.acciones)[number], k: number) => {
    const I = ICONO[x.tipo]
    const hecha = esHecha(x)
    return (
      <li key={x.id}>
        <Card className={clsx('flex gap-3 p-4', hecha && 'opacity-55')}>
          <button
            type="button"
            onClick={() => alternar(x.id)}
            aria-pressed={hecha}
            aria-label={hecha ? 'Marcar como pendiente' : 'Marcar como hecho'}
            className={clsx('grid h-9 w-9 shrink-0 place-items-center rounded-xl border transition-colors', hecha ? 'border-good bg-good text-white' : 'border-line text-muted hover:border-accent hover:text-accent')}
          >
            {hecha ? <Check size={18} /> : <span className="num text-[13px] font-semibold">{k + 1}</span>}
          </button>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone={x.tipo === 'aviso' ? 'warn' : x.tipo === 'recorte' || x.tipo === 'suscripcion' ? 'accent' : 'info'}>
                <I size={11} /> {x.tipo === 'recorte' ? 'Recorte' : x.tipo === 'automatizar' ? 'Automatizar' : x.tipo === 'colchon' ? 'Colchón' : x.tipo === 'deuda' ? 'Préstamo' : x.tipo === 'inversion' ? 'Inversión' : x.tipo === 'suscripcion' ? 'Suscripciones' : 'Ojo'}
              </Badge>
              {x.cuando && <Badge>{etiquetaMesLarga(x.cuando)}</Badge>}
            </div>
            <h3 className={clsx('text-[14.5px] leading-snug font-semibold', hecha && 'line-through')}>{x.titulo}</h3>
            <p className="text-[13.5px] leading-relaxed text-muted">{x.detalle}</p>
          </div>
          {x.mes != null && x.mes > 0 && (
            <div className="flex shrink-0 flex-col items-end">
              <span className="num text-[15px] font-semibold text-good">+{eur(x.mes)}</span>
              <span className="text-[11.5px] text-muted">al mes</span>
            </div>
          )}
        </Card>
      </li>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Ahorro hoy" value={`${eur(p.ahorroHoy)}/mes`} sub="Con tu gasto real" tone={p.ahorroHoy < 300 ? 'warn' : undefined} />
        <Stat label="Ahorro con el plan" value={`${eur(p.ahorroPlan)}/mes`} sub={`+${eur(p.liberasMes)} al mes`} tone="good" />
        <Stat label={`Patrimonio a los ${p.edadFin}`} value={eur(p.patrimonioPlan)} sub={`Sin el plan: ${eur(p.patrimonioHoy)}`} tone="good" />
        <Stat label="Pasos" value={`${p.acciones.length - pendientes}/${p.acciones.length}`} sub={pendientes ? `${pendientes} por hacer` : 'Todo hecho'} />
      </div>
      <ol className="flex flex-col gap-2.5">{pendientesL.map((x, k) => fila(x, k))}</ol>
      {hechasL.length > 0 && (
        <details className="group">
          <summary className="cursor-pointer select-none text-[13px] text-muted">Hechos ({hechasL.length}): toca el check para deshacer</summary>
          <ol className="mt-2.5 flex flex-col gap-2.5">{hechasL.map((x, k) => fila(x, k))}</ol>
        </details>
      )}
      <p className="flex items-center gap-1.5 text-[12px] text-muted">
        <PiggyBank size={13} /> Toca el número de cada paso cuando lo hagas. Al marcar un recorte, su gasto pasa a ser el objetivo y la previsión se recalcula; si no lo cumples, desmárcalo. Los importes salen de tus gastos (objetivos incluidos), préstamos, ingresos anuales y extractos importados.
      </p>
    </div>
  )
}
