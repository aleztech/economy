import { cuadroPrestamo, cuotaHipoteca, planCasa, resumir, type PlanCasa } from './calc'
import { garantias } from './consejos'
import type { Activo, Estado, Supuestos } from './types'

/** Owed at the keys on top of what the bank does not lend: 10 % VAT on the unpaid 75 % plus about 2 % of costs. */
const LLAVES = 0.75 * 0.1 + 0.02

const pagosCasa = (e: Estado) => e.eventos.filter((x) => x.casa && x.tipo === 'gasto').sort((x, y) => x.fecha.localeCompare(y.fecha))

/** Februaries still ahead, up to the last house payment. */
export function febreros(e: Estado): string[] {
  const p = pagosCasa(e)
  if (!p.length) return []
  const l: string[] = []
  for (let y = Number(e.ajustes.inicio.slice(0, 4)); `${y}-02` <= p[p.length - 1].fecha; y++) if (`${y}-02` >= e.ajustes.inicio) l.push(String(y))
  return l
}

const bienVendible = (e: Estado): Activo | undefined => e.activos.find((x) => x.tipo === 'bien' && x.liquido && x.valor > 0)

/** The saved scenario, completed with the current data where nothing was chosen. */
export function supuestosDe(e: Estado): Supuestos {
  const p = pagosCasa(e)
  const r = resumir(e)
  const antes = p.slice(0, -1).reduce((s, x) => s + x.importe, 0) / 0.275
  const porLlaves = (p[p.length - 1]?.importe ?? 0) / LLAVES
  const precio = Math.round((Math.abs(porLlaves - antes) < antes * 0.1 ? porLlaves : antes) / 1000) * 1000
  const enFebrero = r.ingresoRecurrente + e.ingresos.filter((i) => i.frecuencia === 'anual' && (i.mes ?? 1) === 2).reduce((s, i) => s + i.importe, 0)
  return {
    precio,
    hipotecaPct: 80,
    plazo: e.ajustes.plazoHipoteca,
    tipo: e.ajustes.tipoHipoteca,
    ahorro: e.ajustes.objetivoAhorro,
    venderBien: false,
    cancelarPrestamo: false,
    ...e.supuestos,
    febrero: Object.fromEntries(febreros(e).map((y) => [y, e.supuestos?.febrero[y] ?? Math.round(enFebrero)])),
  }
}

export interface Escenario {
  plan: PlanCasa
  hipoteca: number
  cuota: number
  /** Parte de la nómina: cuota y préstamos que sigan vivos. */
  esfuerzo: number
  /** Lo mismo, sumando la pensión de alimentos. */
  esfuerzoPension: number | null
  edadFin: number
  bien?: Activo
  hayPrestamo: boolean
}

/** House plan under the scenario. The real data is not touched. */
export function escenario(e: Estado, s: Supuestos): Escenario | null {
  const real = planCasa(e)
  const pagos = pagosCasa(e)
  if (!real || !pagos.length) return null
  const r = resumir(e)
  const a = e.ajustes
  const ultimo = pagos[pagos.length - 1]
  const g = garantias(e)[0]
  const bien = bienVendible(e)
  const vender = s.venderBien && bien
  const cancelar = s.cancelarPrestamo && g
  const enero = `${ultimo.fecha.slice(0, 4)}-01`
  const mesCancela = enero < a.inicio ? a.inicio : enero

  const sim: Estado = {
    ...e,
    ingresos: [
      ...e.ingresos.filter((i) => !(i.frecuencia === 'anual' && (i.mes ?? 1) === 2)),
      ...Object.entries(s.febrero).map(([y, total]) => ({ id: `feb-${y}`, nombre: 'Bonus', importe: Math.max(0, total - r.ingresoRecurrente), frecuencia: 'anual' as const, mes: 2, desde: `${y}-02`, hasta: `${y}-02` })),
    ],
    // What separates today's budget from the chosen saving, before selling or cancelling anything. It is living money, so it rises with prices.
    gastos: [
      ...e.gastos.filter((x) => !(vender && /moto|honda|yamaha/i.test(vender.nombre) && x.categoria === 'Seguros' && /moto/i.test(x.nombre))),
      { id: 'ajuste-ahorro', nombre: 'Ajuste', categoria: 'Otros', importe: real.ahorroMes - s.ahorro, frecuencia: 'mensual' },
    ],
    // Pledged investments never count as money for the house unless the loan is cancelled.
    activos: e.activos.filter((x) => x !== vender).map((x) => (garantias(e).some((y) => y.activo.id === x.id) ? { ...x, liquido: false } : x)),
    prestamos: (e.prestamos ?? []).map((p) => (cancelar && p.id === g.prestamo.id ? { ...p, amortizaciones: [...p.amortizaciones, { id: 'cancela', fecha: mesCancela, importe: p.capital, modo: 'plazo' as const }] } : p)),
    eventos: [
      ...e.eventos.map((x) => (x.id === ultimo.id ? { ...x, importe: Math.max(0, s.precio * (LLAVES + 0.75 - s.hipotecaPct / 100)) } : x)),
      ...(vender ? [{ id: 'venta-bien', nombre: 'Venta', importe: vender.valor, fecha: a.inicio, tipo: 'ingreso' as const }] : []),
      ...(cancelar ? [{ id: 'venta-cartera', nombre: 'Venta cartera', importe: g.activo.valor, fecha: mesCancela, tipo: 'ingreso' as const, activoId: g.activo.id }] : []),
    ],
  }
  const plan = planCasa(sim)
  if (!plan) return null
  const hipoteca = (s.precio * s.hipotecaPct) / 100
  const cuota = cuotaHipoteca(hipoteca, s.tipo, s.plazo)
  const otras = (sim.prestamos ?? []).reduce((t, p) => {
    const c = cuadroPrestamo(p)
    return c.fin > ultimo.fecha ? t + c.cuotaInicial : t
  }, 0)
  const pension = e.gastos.filter((x) => /alimentos/i.test(x.nombre) && x.frecuencia === 'mensual').reduce((t, x) => t + x.importe, 0)
  const mes = (ym: string) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7))
  const anos = Math.round((mes(ultimo.fecha) - mes(a.inicio)) / 12)
  return {
    plan,
    hipoteca,
    cuota,
    esfuerzo: (cuota + otras) / r.ingresoRecurrente,
    esfuerzoPension: pension > 0 ? (cuota + otras + pension) / r.ingresoRecurrente : null,
    edadFin: a.edad + anos + s.plazo,
    bien,
    hayPrestamo: !!g,
  }
}
