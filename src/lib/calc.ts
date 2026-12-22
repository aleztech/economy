import type { Activo, Aportacion, Cierre, Estado, Evento, Gasto, Categoria, Prestamo } from './types'
import { sumarMeses } from './format'

/** Si un gasto o ingreso con fechas de inicio y fin está vigente en el mes ym (AAAA-MM). */
export const vigente = (x: { desde?: string; hasta?: string }, ym: string) => (!x.desde || ym >= x.desde) && (!x.hasta || ym <= x.hasta)

const mesesEntre = (a: string, b: string) => {
  const [ya, ma] = a.split('-').map(Number)
  const [yb, mb] = b.split('-').map(Number)
  return yb * 12 + mb - (ya * 12 + ma)
}

/** Importe medio al mes de una aportación: las anuales se reparten en 12 y las puntuales no son recurrentes. */
export const aportMensual = (a: Aportacion) => (a.frecuencia === 'anual' ? a.importe / 12 : a.frecuencia === 'puntual' ? 0 : a.importe)

/** Lo que se aporta en un mes concreto. */
export const aportEnMes = (a: Aportacion, ym: string) => {
  if (a.frecuencia === 'anual') return Number(ym.slice(5)) === (a.mes ?? 1) ? a.importe : 0
  if (a.frecuencia === 'puntual') return a.fecha === ym ? a.importe : 0
  return a.importe
}

/** Valor de un bien (coche…) en el mes ym: 0 antes de comprarlo, después se deprecia cada año. */
export function valorBien(a: Activo, ym: string, inicio: string): number {
  if (a.tipo !== 'bien') return 0
  if (a.desde && ym < a.desde) return 0
  const meses = Math.max(0, mesesEntre(a.desde ?? inicio, ym))
  return a.valor * (1 - (a.depreciacion ?? 0) / 100) ** (meses / 12)
}

/** Importe mensual medio de un gasto en los 12 meses que empiezan en hoy (cuenta solo los meses vigentes). */
export const mensualMedio = (g: Gasto, hoy: string) => (mensual(g) * Array.from({ length: 12 }, (_, k) => sumarMeses(hoy, k)).filter((ym) => vigente(g, ym)).length) / 12

const cuotaFrancesa = (capital: number, i: number, n: number) => (n <= 0 ? capital : i === 0 ? capital / n : (capital * i) / (1 - (1 + i) ** -n))

export interface MesPrestamo {
  ym: string
  cuota: number
  intereses: number
  amortizado: number
  /** Pago anticipado de ese mes. */
  anticipado: number
  /** Capital pendiente tras pagar la cuota y el anticipado. */
  pendiente: number
}

export interface CuadroPrestamo {
  meses: MesPrestamo[]
  cuotaInicial: number
  intereses: number
  /** Intereses sin amortizaciones anticipadas, para comparar. */
  interesesSinAnticipos: number
  fin: string
}

/** Cuadro de amortización (sistema francés) con pagos anticipados. */
export function cuadroPrestamo(p: Prestamo, conAnticipos = true): CuadroPrestamo {
  const i = (1 + p.tae / 100) ** (1 / 12) - 1
  let pendiente = p.capital
  let cuota = cuotaFrancesa(p.capital, i, p.plazoMeses)
  const cuotaInicial = cuota
  const meses: MesPrestamo[] = []
  let intereses = 0
  for (let k = 0; k < p.plazoMeses + 1 && pendiente > 0.005; k++) {
    const ym = sumarMeses(p.inicio, k)
    const int = pendiente * i
    const pago = Math.min(cuota, pendiente + int)
    const amortizado = pago - int
    pendiente -= amortizado
    intereses += int
    let anticipado = 0
    if (conAnticipos)
      for (const a of p.amortizaciones.filter((x) => x.fecha === ym)) {
        const imp = Math.min(Math.max(0, a.importe), pendiente)
        if (!imp) continue
        anticipado += imp
        pendiente -= imp
        if (a.modo === 'cuota') cuota = cuotaFrancesa(pendiente, i, p.plazoMeses - k - 1)
      }
    if (pendiente < 0.005) pendiente = 0
    meses.push({ ym, cuota: pago, intereses: int, amortizado, anticipado, pendiente })
  }
  const sin = conAnticipos && p.amortizaciones.length ? cuadroPrestamo(p, false).intereses : intereses
  return { meses, cuotaInicial, intereses, interesesSinAnticipos: sin, fin: meses.length ? meses[meses.length - 1].ym : p.inicio }
}

/** Capital pendiente de un préstamo justo antes del mes ym. */
export function pendienteAntesDe(p: Prestamo, ym: string): number {
  if (ym <= p.inicio) return p.capital
  const c = cuadroPrestamo(p)
  const prev = c.meses.filter((m) => m.ym < ym)
  return prev.length ? prev[prev.length - 1].pendiente : p.capital
}

/** Importe mensual equivalente de un gasto. */
export const mensual = (g: Pick<Gasto, 'importe' | 'frecuencia'>) =>
  g.frecuencia === 'mensual' ? g.importe : g.frecuencia === 'trimestral' ? g.importe / 3 : g.importe / 12

export interface Resumen {
  ingresoRecurrente: number
  ingresoAnual: number
  ingresoMedioMes: number
  gastoMes: number
  gastoFijoMes: number
  gastoVariableMes: number
  /** Aportaciones que salen hacia fondos y plan de pensiones. */
  aportMes: number
  /** Lo que se aparta cada mes a colchón o piso: se queda en la cuenta. */
  aportCuenta: number
  aportFondos: number
  aportPension: number
  resultadoMes: number
  excedenteMes: number
  tasaAhorro: number
  porCategoria: { categoria: Categoria; importe: number }[]
  vivienda: number
  efectivo: number
  invertido: number
  liquidoInvertido: number
  patrimonio: number
  mesesColchon: number
  gastosSinRellenar: number
  /** Coste anual medio (%) de lo invertido, ponderado por saldo. */
  costeMedio: number
  /** Valor actual de los bienes que se deprecian (coche…). */
  bienes: number
  /** Capital pendiente de los préstamos hoy. */
  deuda: number
  /** Cuotas de préstamos este mes. */
  cuotaMes: number
}

export function resumir(e: Estado): Resumen {
  // Media de los próximos 12 meses: los gastos e ingresos con fechas cuentan solo los meses en que están vigentes.
  const hoy = e.ajustes.inicio
  const prox = Array.from({ length: 12 }, (_, k) => sumarMeses(hoy, k))
  const peso = (x: { desde?: string; hasta?: string }) => prox.filter((ym) => vigente(x, ym)).length / 12
  const ingresoRecurrente = e.ingresos.filter((i) => i.frecuencia === 'mensual').reduce((s, i) => s + i.importe * peso(i), 0)
  const ingresoAnual =
    ingresoRecurrente * 12 +
    e.ingresos
      .filter((i) => i.frecuencia === 'anual')
      .reduce((s, i) => s + (prox.some((ym) => Number(ym.slice(5)) === (i.mes ?? 1) && vigente(i, ym)) ? i.importe : 0), 0)
  const ingresoMedioMes = ingresoAnual / 12
  const gastosHoy = e.gastos.map((g) => ({ g, m: mensual(g) * peso(g) }))
  // Cuotas de préstamos de los próximos 12 meses, como gasto fijo de su categoría.
  const cuotas = (e.prestamos ?? []).map((p) => ({ p, cuota: cuadroPrestamo(p).meses.filter((m) => prox.includes(m.ym)).reduce((s, m) => s + m.cuota, 0) / 12 })).filter((x) => x.cuota > 0)
  const cuotaMes = cuotas.reduce((s, x) => s + x.cuota, 0)
  const gastoMes = gastosHoy.reduce((s, x) => s + x.m, 0) + cuotaMes
  const gastoFijoMes = gastosHoy.filter((x) => x.g.fijo).reduce((s, x) => s + x.m, 0) + cuotaMes
  const deuda = (e.prestamos ?? []).reduce((s, p) => s + (p.inicio > hoy ? 0 : pendienteAntesDe(p, hoy)), 0)
  const aportFondos = e.aportaciones.filter((a) => a.destino === 'fondos').reduce((s, a) => s + aportMensual(a), 0)
  const aportPension = e.aportaciones.filter((a) => a.destino === 'pension').reduce((s, a) => s + aportMensual(a), 0)
  const aportMes = aportFondos + aportPension
  const aportCuenta = e.aportaciones.filter((a) => a.destino === 'colchon' || a.destino === 'piso').reduce((s, a) => s + aportMensual(a), 0)
  const resultadoMes = ingresoMedioMes - gastoMes
  const mapa = new Map<Categoria, number>()
  for (const { g, m } of gastosHoy) mapa.set(g.categoria, (mapa.get(g.categoria) ?? 0) + m)
  for (const { p, cuota } of cuotas) mapa.set(p.categoria, (mapa.get(p.categoria) ?? 0) + cuota)
  const porCategoria = [...mapa.entries()]
    .map(([categoria, importe]) => ({ categoria, importe }))
    .filter((c) => c.importe > 0)
    .sort((a, b) => b.importe - a.importe)
  const esInversion = (a: Activo) => a.tipo !== 'efectivo' && a.tipo !== 'bien'
  const efectivo = e.activos.filter((a) => a.tipo === 'efectivo').reduce((s, a) => s + a.valor, 0)
  const invertido = e.activos.filter(esInversion).reduce((s, a) => s + a.valor, 0)
  const liquidoInvertido = e.activos.filter((a) => esInversion(a) && a.liquido).reduce((s, a) => s + a.valor, 0)
  const costeMedio = invertido > 0 ? e.activos.filter(esInversion).reduce((s, a) => s + a.valor * (a.coste ?? 0), 0) / invertido : 0
  const bienes = e.activos.reduce((s, a) => s + valorBien(a, hoy, hoy), 0)
  return {
    ingresoRecurrente,
    ingresoAnual,
    ingresoMedioMes,
    gastoMes,
    gastoFijoMes,
    gastoVariableMes: gastoMes - gastoFijoMes,
    aportMes,
    aportCuenta,
    aportFondos,
    aportPension,
    resultadoMes,
    excedenteMes: resultadoMes - aportMes,
    tasaAhorro: ingresoMedioMes > 0 ? resultadoMes / ingresoMedioMes : 0,
    porCategoria,
    vivienda: mapa.get('Vivienda') ?? 0,
    efectivo,
    invertido,
    liquidoInvertido,
    patrimonio: efectivo + invertido + bienes - deuda,
    bienes,
    deuda,
    cuotaMes,
    mesesColchon: gastoMes > 0 ? efectivo / gastoMes : Infinity,
    gastosSinRellenar: e.gastos.filter((g) => !g.importe).length,
    costeMedio,
  }
}

export interface MesFlujo {
  ym: string
  ano: number
  edad: number
  ingresos: number
  nomina: number
  ingresosAnuales: number
  ingresosExtra: number
  gastos: number
  alquiler: number
  familia: number
  otrosGastos: number
  extraordinarios: number
  aportaciones: number
  neto: number
  efectivo: number
  invertido: number
  patrimonio: number
  /** Cuotas de préstamos del mes (incluidas en gastos). */
  cuotas: number
  /** Capital pendiente de préstamos al final del mes. */
  deuda: number
  /** Valor de los bienes (coche…) al final del mes. */
  bienes: number
  /** Pagado a cuenta de la casa hasta este mes (incluido). */
  casa: number
  notas: string[]
}

/** Factor de crecimiento de un gasto en un mes dado de la previsión. */
function factorGasto(g: Gasto, e: Estado, ym: string, k: number): number {
  const a = e.ajustes
  const y = Number(ym.slice(0, 4))
  const y0 = Number(a.inicio.slice(0, 4))
  const modo = g.indexa ?? (g.categoria === 'Vivienda' ? 'alquiler' : 'ipc')
  if (modo === 'ninguna') return 1
  if (modo === 'alquiler') {
    // Sube en cada aniversario del contrato posterior al inicio de la previsión.
    let n = 0
    for (let j = 1; j <= k; j++) if (Number(sumarMeses(a.inicio, j).slice(5)) === a.mesSubidaAlquiler) n++
    return (1 + a.subidaAlquiler / 100) ** n
  }
  const pctAnual = modo === 'propia' ? g.subida ?? a.inflacionGastos : a.inflacionGastos
  const base = g.anoBase ?? y0
  return (1 + pctAnual / 100) ** Math.max(0, y - base)
}

/** Value each linked sale takes out of its asset: the amount sold, never more than what is left of it. */
function ventasActivos(e: Estado): { fecha: string; activo: Activo; importe: number }[] {
  const queda = new Map(e.activos.map((x) => [x.id, x.valor]))
  return e.eventos
    .filter((ev) => ev.tipo === 'ingreso' && ev.activoId && ev.fecha >= e.ajustes.inicio)
    .sort((x, y) => x.fecha.localeCompare(y.fecha))
    .flatMap((ev) => {
      const activo = e.activos.find((x) => x.id === ev.activoId)
      if (!activo || activo.tipo === 'efectivo' || activo.tipo === 'bien') return []
      const importe = Math.min(ev.importe, queda.get(activo.id) ?? 0)
      queda.set(activo.id, (queda.get(activo.id) ?? 0) - importe)
      return [{ fecha: ev.fecha, activo, importe }]
    })
}

/** Flujo de caja mes a mes con subidas salariales, actualización de gastos e inversión. */
export function flujo(e: Estado, meses = 24): MesFlujo[] {
  const r = resumir(e)
  const a = e.ajustes
  const y0 = Number(a.inicio.slice(0, 4))
  // Rentabilidad nominal mensual: base real + 2,5 % de inflación de referencia (fija, para que los escenarios de gastos no inflen la inversión).
  const rm = (1 + (a.rentBase - r.costeMedio + 2.5) / 100) ** (1 / 12) - 1
  let caja = r.efectivo
  let invertido = r.invertido
  // Interés de las cuentas remuneradas (media ponderada por saldo), neto de la retención del 19 %.
  const cuentas = e.activos.filter((x) => x.tipo === 'efectivo')
  const saldoCuentas = cuentas.reduce((s, x) => s + x.valor, 0)
  const taeCaja = saldoCuentas > 0 ? cuentas.reduce((s, x) => s + x.valor * (x.interes ?? 0), 0) / saldoCuentas : 0
  const rCaja = (1 + (taeCaja * 0.81) / 100) ** (1 / 12) - 1
  const cuadros = (e.prestamos ?? []).map((p) => {
    const c = cuadroPrestamo(p)
    return { p, porMes: new Map(c.meses.map((m) => [m.ym, m])) }
  })
  const ventas = ventasActivos(e)
  const out: MesFlujo[] = []
  let casa = 0
  for (let k = 0; k < meses; k++) {
    const ym = sumarMeses(a.inicio, k)
    const y = Number(ym.slice(0, 4))
    const m = Number(ym.slice(5))
    const notas: string[] = []
    let nomina = 0
    let ingresosAnuales = 0
    let ingresosExtra = 0
    for (const i of e.ingresos) {
      if (!vigente(i, ym)) continue
      const f = i.crece ? (1 + a.subidaSalario / 100) ** Math.max(0, y - y0) : 1
      if (i.frecuencia === 'mensual') nomina += i.importe * f
      else if ((i.mes ?? 1) === m) {
        ingresosAnuales += i.importe * f
        notas.push(`+ ${i.nombre}`)
      }
    }
    let alquiler = 0
    let familia = 0
    let otrosGastos = 0
    for (const g of e.gastos) {
      if (!vigente(g, ym)) continue
      let imp = 0
      if (g.frecuencia === 'mensual') imp = g.importe
      else if (g.frecuencia === 'trimestral' && (m - 1) % 3 === ((g.mes ?? 1) - 1) % 3) imp = g.importe
      else if (g.frecuencia === 'anual' && (g.mes ?? 1) === m) {
        imp = g.importe
        if (g.importe) notas.push(`− ${g.nombre}`)
      }
      if (!imp) continue
      imp *= factorGasto(g, e, ym, k)
      if (g.categoria === 'Vivienda') alquiler += imp
      else if (g.categoria === 'Familia') familia += imp
      else otrosGastos += imp
    }
    let extraordinarios = 0
    let cuotas = 0
    let deuda = 0
    for (const c of cuadros) {
      const mp = c.porMes.get(ym)
      if (mp) {
        cuotas += mp.cuota
        if (c.p.categoria === 'Vivienda') alquiler += mp.cuota
        else if (c.p.categoria === 'Familia') familia += mp.cuota
        else otrosGastos += mp.cuota
        if (mp.anticipado) {
          extraordinarios += mp.anticipado
          notas.push(`− Amortización ${c.p.nombre}`)
        }
        if (mp.pendiente === 0) notas.push(`✓ ${c.p.nombre} pagado`)
        deuda += mp.pendiente
      }
    }
    for (const ev of e.eventos) if (ev.fecha === ym) {
      if (ev.tipo === 'gasto') {
        extraordinarios += ev.importe
        if (ev.casa) casa += ev.importe
      } else {
        ingresosExtra += ev.importe
      }
      notas.push(`${ev.tipo === 'gasto' ? '−' : '+'} ${ev.nombre}`)
    }
    for (const v of ventas) if (v.fecha === ym) invertido = Math.max(0, invertido - v.importe)
    // Las aportaciones a colchón/piso se quedan en liquidez; las de fondos y pensión salen hacia la inversión.
    const aportaciones = e.aportaciones.filter((x) => x.destino === 'fondos' || x.destino === 'pension').reduce((s, x) => s + aportEnMes(x, ym), 0)
    for (const x of e.aportaciones) if (x.frecuencia && x.frecuencia !== 'mensual' && aportEnMes(x, ym)) notas.push(`→ ${x.nombre}`)
    const ingresos = nomina + ingresosAnuales + ingresosExtra
    const gastos = alquiler + familia + otrosGastos
    const neto = ingresos - gastos - extraordinarios - aportaciones
    const intereses = Math.max(0, caja) * rCaja
    caja += neto + intereses
    invertido = invertido * (1 + rm) + aportaciones
    const bienes = e.activos.reduce((s, x) => s + valorBien(x, ym, a.inicio), 0)
    out.push({
      ym, ano: y, edad: a.edad + (y - y0), ingresos, nomina, ingresosAnuales, ingresosExtra, gastos, alquiler, familia, otrosGastos,
      extraordinarios, aportaciones, neto, efectivo: caja, invertido, patrimonio: caja + invertido + bienes + casa - deuda, cuotas, deuda, bienes, casa, notas,
    })
  }
  return out
}

/** Meses de previsión hasta el final del último año del horizonte. */
export const mesesHorizonte = (e: Estado, anos = e.ajustes.anosPrevision) => {
  const m0 = Number(e.ajustes.inicio.slice(5))
  return 12 - m0 + 1 + anos * 12
}

export interface AnoFlujo {
  ano: number
  edad: number
  meses: number
  ingresos: number
  nomina: number
  ingresosAnuales: number
  ingresosExtra: number
  gastos: number
  alquiler: number
  familia: number
  otrosGastos: number
  extraordinarios: number
  aportaciones: number
  neto: number
  efectivo: number
  invertido: number
  patrimonio: number
  tasaAhorro: number
  cuotas: number
  deuda: number
  bienes: number
}

export function porAnos(f: MesFlujo[]): AnoFlujo[] {
  const m = new Map<number, MesFlujo[]>()
  for (const x of f) m.set(x.ano, [...(m.get(x.ano) ?? []), x])
  return [...m.entries()].map(([ano, l]) => {
    const sum = (k: keyof MesFlujo) => l.reduce((s, x) => s + (x[k] as number), 0)
    const last = l[l.length - 1]
    const ingresos = sum('ingresos')
    const gastos = sum('gastos')
    return {
      ano, edad: last.edad, meses: l.length, ingresos, nomina: sum('nomina'), ingresosAnuales: sum('ingresosAnuales'), ingresosExtra: sum('ingresosExtra'),
      gastos, alquiler: sum('alquiler'), familia: sum('familia'), otrosGastos: sum('otrosGastos'), extraordinarios: sum('extraordinarios'),
      aportaciones: sum('aportaciones'), neto: sum('neto'), efectivo: last.efectivo, invertido: last.invertido, patrimonio: last.patrimonio,
      tasaAhorro: ingresos > 0 ? (ingresos - gastos - sum('extraordinarios')) / ingresos : 0,
      cuotas: sum('cuotas'),
      deuda: last.deuda,
      bienes: last.bienes,
    }
  })
}

/** Copia del estado con los gastos llevados a su objetivo de recorte. */
export function conObjetivos(e: Estado): Estado {
  return {
    ...e,
    gastos: e.gastos.map((g) => {
      if (g.objetivo == null) return g
      const f = g.frecuencia === 'mensual' ? 1 : g.frecuencia === 'trimestral' ? 3 : 12
      return { ...g, importe: g.objetivo * f }
    }),
  }
}

export interface Estres {
  id: string
  nombre: string
  descripcion: string
  efectivoFinal: number
  patrimonioFinal: number
  minimoEfectivo: number
  mesMinimo: string
  diferencia: number
}

/** Escenarios de riesgo: misma previsión con un golpe aplicado. */
export function pruebasEstres(e: Estado): Estres[] {
  const n = mesesHorizonte(e)
  const base = flujo(e, n)
  const fin = base[base.length - 1]
  const r = resumir(e)
  const casos: { id: string; nombre: string; descripcion: string; est: Estado; ajusteInv?: number }[] = [
    { id: 'base', nombre: 'Previsión base', descripcion: 'Lo que tienes configurado.', est: e },
    {
      id: 'sin-variable',
      nombre: 'Sin variable',
      descripcion: 'El variable no se cobra ningún año.',
      est: { ...e, ingresos: e.ingresos.filter((i) => !(i.frecuencia === 'anual' && /variable/i.test(i.nombre))) },
    },
    {
      id: 'paro',
      nombre: '6 meses sin nómina',
      descripcion: 'Pierdes el empleo el próximo año durante 6 meses (sin contar el paro).',
      est: {
        ...e,
        eventos: [...e.eventos, { id: 'paro', nombre: 'Sin nómina 6 meses', importe: r.ingresoRecurrente * 6, fecha: sumarMeses(e.ajustes.inicio, 12), tipo: 'gasto' }],
      },
    },
    { id: 'alquiler', nombre: 'Alquiler +5 % al año', descripcion: 'El alquiler sube el doble de lo previsto (cambio de piso o fin del contrato).', est: { ...e, ajustes: { ...e.ajustes, subidaAlquiler: 5 } } },
    { id: 'inflacion', nombre: 'Inflación del 4 %', descripcion: 'Los gastos corrientes suben un 4 % al año y el sueldo solo un 1 %.', est: { ...e, ajustes: { ...e.ajustes, inflacionGastos: 4 } } },
    { id: 'bolsa', nombre: 'Caída de bolsa del 30 %', descripcion: 'Tus fondos y el plan de pensiones caen un 30 % el primer año y no recuperan en el periodo.', est: e, ajusteInv: 0.7 },
  ]
  return casos.map((c) => {
    const f = flujo(c.est, n)
    const ult = f[f.length - 1]
    const inv = c.ajusteInv != null ? ult.invertido * c.ajusteInv : ult.invertido
    const min = f.reduce((m, x) => (x.efectivo < m.efectivo ? x : m), f[0])
    const patrimonioFinal = ult.patrimonio - ult.invertido + inv
    return { id: c.id, nombre: c.nombre, descripcion: c.descripcion, efectivoFinal: ult.efectivo, patrimonioFinal, minimoEfectivo: min.efectivo, mesMinimo: min.ym, diferencia: patrimonioFinal - fin.patrimonio }
  })
}

/** Valor futuro de una aportación anual constante a tipo r durante n años (fin de año). */
export const fvAnualidad = (pago: number, r: number, n: number) => (r === 0 ? pago * n : (pago * ((1 + r) ** n - 1)) / r)

export interface PuntoProyeccion {
  edad: number
  pes: number
  base: number
  opt: number
  objetivo: number
  aportado: number
}

/** Proyección en euros de hoy (rentabilidad real) de todo lo invertido a largo plazo. */
export function proyeccion(e: Estado, extraMensual = 0): PuntoProyeccion[] {
  const r = resumir(e)
  const a = e.ajustes
  const inicial = r.invertido
  const anual = (r.aportFondos + r.aportPension + extraMensual) * 12
  const objetivo = objetivoJubilacion(e)
  const out: PuntoProyeccion[] = []
  for (let n = 0; n <= Math.max(0, a.edadJubilacion - a.edad); n++) {
    // Rentabilidad del mercado menos lo que te cobran los fondos.
    const v = (rp: number) => inicial * (1 + (rp - r.costeMedio) / 100) ** n + fvAnualidad(anual, (rp - r.costeMedio) / 100, n)
    out.push({ edad: a.edad + n, pes: v(a.rentPes), base: v(a.rentBase), opt: v(a.rentOpt), objetivo, aportado: inicial + anual * n })
  }
  return out
}

/** Capital necesario (euros de hoy) para pagar la vivienda actual con la tasa de retirada. */
export const objetivoJubilacion = (e: Estado) => (resumir(e).vivienda * 12) / (e.ajustes.tasaRetiro / 100)

/** Aportación mensual extra necesaria para llegar al objetivo en el escenario base. */
export function aportacionNecesaria(e: Estado): number {
  const p = proyeccion(e)
  const fin = p[p.length - 1]
  const falta = fin.objetivo - fin.base
  if (falta <= 0) return 0
  const n = e.ajustes.edadJubilacion - e.ajustes.edad
  const factor = fvAnualidad(1, (e.ajustes.rentBase - resumir(e).costeMedio) / 100, n)
  return factor > 0 ? falta / factor / 12 : Infinity
}

export const cuotaHipoteca = (capital: number, tipoAnual: number, anos: number) => {
  const i = tipoAnual / 100 / 12
  const n = anos * 12
  return i === 0 ? capital / n : (capital * i) / (1 - (1 + i) ** -n)
}

export interface PlanPiso {
  necesario: number
  entrada: number
  gastosCompra: number
  colchon: number
  disponibleHoy: number
  fecha: string | null
  mesesHasta: number | null
  capital: number
  cuota: number
  costeMensualPropietario: number
  serie: { ym: string; disponible: number; necesario: number }[]
  /** Ingreso neto mensual que suele contar el banco: lo mensual permanente. */
  ingresoNomina: number
  /** Lo mismo más los ingresos anuales permanentes (variable), sin la devolución del IRPF. */
  ingresoConVariable: number
  /** Cuotas de otros préstamos vivos al empezar la previsión. */
  otrasCuotas: number
  /** (Cuota hipoteca + otras cuotas) / ingreso. */
  esfuerzoNomina: number
  esfuerzoConVariable: number
  /** Préstamo hipotecario máximo con una tasa de esfuerzo del 30 % y del 35 % (con variable). */
  capitalMax30: number
  capitalMax35: number
}

/** Ingresos que no cuentan para el banco: devoluciones de Hacienda. */
const NO_COMPUTA = /irpf|hacienda|devoluci/i

/** Tasa de esfuerzo: lo que el banco mira para conceder la hipoteca. */
export function esfuerzoHipoteca(e: Estado, cuota: number) {
  const a = e.ajustes
  const permanentes = e.ingresos.filter((x) => !x.hasta && vigente(x, a.inicio) && !NO_COMPUTA.test(x.nombre))
  const ingresoNomina = permanentes.filter((x) => x.frecuencia === 'mensual').reduce((s, x) => s + x.importe, 0)
  const ingresoConVariable = ingresoNomina + permanentes.filter((x) => x.frecuencia === 'anual').reduce((s, x) => s + x.importe, 0) / 12
  const otrasCuotas = (e.prestamos ?? []).reduce((s, p) => {
    const c = cuadroPrestamo(p)
    return c.fin >= a.inicio ? s + c.cuotaInicial : s
  }, 0)
  const unidad = cuotaHipoteca(1, a.tipoHipoteca, a.plazoHipoteca)
  const capitalMax = (tasa: number) => Math.max(0, (ingresoConVariable * tasa - otrasCuotas) / unidad)
  return {
    ingresoNomina,
    ingresoConVariable,
    otrasCuotas,
    esfuerzoNomina: ingresoNomina > 0 ? (cuota + otrasCuotas) / ingresoNomina : Infinity,
    esfuerzoConVariable: ingresoConVariable > 0 ? (cuota + otrasCuotas) / ingresoConVariable : Infinity,
    capitalMax30: capitalMax(0.3),
    capitalMax35: capitalMax(0.35),
  }
}

export function planPiso(e: Estado): PlanPiso {
  const a = e.ajustes
  const r = resumir(e)
  const entrada = (a.precioPiso * a.entradaPct) / 100
  const gastosCompra = (a.precioPiso * a.gastosCompraPct) / 100
  const colchon = r.gastoMes * a.colchonMeses
  const necesario = entrada + gastosCompra + colchon
  const extra = a.usarFondosParaPiso ? r.liquidoInvertido : 0
  const f = flujo(e, 12 * 12)
  const serie = f.filter((_, k) => k % 3 === 0).map((m) => ({ ym: m.ym, disponible: m.efectivo + extra, necesario }))
  const hit = f.find((m) => m.efectivo + extra >= necesario)
  const capital = a.precioPiso - entrada
  const cuota = cuotaHipoteca(capital, a.tipoHipoteca, a.plazoHipoteca)
  return {
    necesario,
    entrada,
    gastosCompra,
    colchon,
    disponibleHoy: r.efectivo + extra,
    fecha: r.efectivo + extra >= necesario ? a.inicio : hit?.ym ?? null,
    mesesHasta: r.efectivo + extra >= necesario ? 0 : hit ? f.indexOf(hit) + 1 : null,
    capital,
    cuota,
    costeMensualPropietario: cuota + a.gastosPropietarioMes + (a.precioPiso * a.mantenimientoPct) / 100 / 12,
    serie,
    ...esfuerzoHipoteca(e, cuota),
  }
}

export interface FilaAlcanzable {
  etiqueta: string
  meses: number
  disponible: number
  precio: number
  limita: 'ahorro' | 'cuota'
}

export interface Alcanzable {
  /** Hipoteca máxima con una tasa de esfuerzo del 35 % (con variable). */
  capitalMax: number
  /** Precio máximo que permite esa hipoteca con la entrada de los ajustes. */
  precioPorCuota: number
  ritmo: FilaAlcanzable[]
  recortes: FilaAlcanzable[]
}

/** Casa más cara que puedes comprar hoy, en 12 y en 24 meses: el límite es el ahorro o lo que el banco presta. */
export function alcanzable(e: Estado): Alcanzable {
  const a = e.ajustes
  const { capitalMax35 } = esfuerzoHipoteca(e, 0)
  const financiado = 1 - a.entradaPct / 100
  const precioPorCuota = financiado > 0 ? capitalMax35 / financiado : Infinity
  const porEfectivo = (pct: number) => (pct > 0 ? 1 / pct : Infinity)
  const filas = (est: Estado): FilaAlcanzable[] => {
    const re = resumir(est)
    const colchon = re.gastoMes * a.colchonMeses
    const extra = a.usarFondosParaPiso ? re.liquidoInvertido : 0
    const f = flujo(est, 24)
    return [
      { etiqueta: 'Hoy', meses: 0, disponible: re.efectivo + extra },
      { etiqueta: 'En 12 meses', meses: 12, disponible: f[11].efectivo + extra },
      { etiqueta: 'En 24 meses', meses: 24, disponible: f[23].efectivo + extra },
    ].map((x) => {
      const porAhorro = Math.max(0, x.disponible - colchon) * porEfectivo((a.entradaPct + a.gastosCompraPct) / 100)
      return { ...x, precio: Math.min(porAhorro, precioPorCuota), limita: porAhorro <= precioPorCuota ? 'ahorro' : 'cuota' }
    })
  }
  return { capitalMax: capitalMax35, precioPorCuota, ritmo: filas(e), recortes: filas(conObjetivos(e)) }
}

/** Alquiler frente a hipoteca, en euros nominales, a lo largo del plazo. */
export function alquilerVsCompra(e: Estado) {
  const a = e.ajustes
  const r = resumir(e)
  const p = planPiso(e)
  const out: { ano: number; edad: number; alquiler: number; propiedad: number; acumAlquiler: number; acumPropiedad: number }[] = []
  let acA = 0
  let acP = 0
  for (let n = 0; n <= a.plazoHipoteca + 5; n++) {
    const alquiler = r.vivienda * (1 + a.subidaAlquiler / 100) ** n
    const mant = (a.precioPiso * a.mantenimientoPct) / 100 / 12
    const gastosProp = (a.gastosPropietarioMes + mant) * (1.025 ** n)
    const propiedad = (n < a.plazoHipoteca ? p.cuota : 0) + gastosProp
    acA += alquiler * 12
    acP += propiedad * 12
    out.push({ ano: n, edad: a.edad + n, alquiler, propiedad, acumAlquiler: acA, acumPropiedad: acP })
  }
  return out
}

export interface PagoCasa {
  ev: Evento
  pagado: boolean
  /** Efectivo previsto al final de ese mes, ya pagado (negativo: lo que tiene que salir de los fondos). */
  despues: number
  /** Lo que tienes que haber sacado de los fondos hasta ese mes. */
  deFondos: number
  /** Lo que falta aun vendiendo todos los fondos disponibles. */
  falta: number
}

export interface PlanCasa {
  pagos: PagoCasa[]
  total: number
  pagado: number
  /** Lo que ahorras cada mes con tu presupuesto (sin bonus ni otros extras). */
  ahorroMes: number
  /** Lo que tendrías que ahorrar cada mes desde ahora para llegar a todos los pagos, vendiendo los fondos disponibles. */
  ahorroNecesario: number
  /** Ahorro máximo posible de tus ingresos mensuales: gastando 0 € en vivir. */
  ahorroMaximo: number
  /** Lo que falta en el peor mes tras vender los fondos disponibles, y ese mes. */
  falta: number
  mesFalta: string
  /** Lo que queda tras el último pago (cuenta + fondos sin vender); negativo si no llegas. */
  sobraFinal: number
  /** Mes con menos margen y cuánto queda en él. */
  margenMinimo: number
  mesMinimo: string
  /** Fondos y acciones que aún puedes vender, sin contar ventas ya apuntadas. */
  disponible: number
}

/** Can you make every house payment, and how much must you save each month to do it? */
export function planCasa(e: Estado): PlanCasa | null {
  const a = e.ajustes
  const evs = e.eventos.filter((x) => x.casa && x.tipo === 'gasto').sort((x, y) => x.fecha.localeCompare(y.fecha))
  const pendientes = evs.filter((x) => x.fecha >= a.inicio)
  if (!pendientes.length) return null
  const f = flujo(e, mesesEntre(a.inicio, pendientes[pendientes.length - 1].fecha) + 1)
  const r = resumir(e)
  const ventas = ventasActivos(e).filter((v) => v.activo.liquido)
  // A planned sale is already in the cash forecast: do not count the same money again.
  const fondosEn = (ym: string) => r.liquidoInvertido - ventas.filter((v) => v.fecha <= ym).reduce((s, v) => s + v.importe, 0)
  const margenes = f.map((m) => m.efectivo + fondosEn(m.ym))
  const huecos = margenes.map((m) => Math.max(0, -m))
  const justo = margenes.reduce((x, m, k) => (m < margenes[x] ? k : x), 0)
  // Saving s more each month adds s·(k+1) by month k (interest ignored): the tightest month sets s.
  const extra = huecos.reduce((x, h, k) => Math.max(x, h / (k + 1)), 0)
  const peor = huecos.reduce((x, h, k) => (h > huecos[x] ? k : x), 0)
  const ahorroMes = r.ingresoRecurrente - r.gastoMes - r.aportMes
  return {
    pagos: evs.map((ev) => {
      const k = mesesEntre(a.inicio, ev.fecha)
      if (ev.fecha < a.inicio) return { ev, pagado: true, despues: 0, deFondos: 0, falta: 0 }
      return { ev, pagado: false, despues: f[k].efectivo, deFondos: Math.max(0, -f[k].efectivo), falta: huecos[k] }
    }),
    total: evs.reduce((s, x) => s + x.importe, 0),
    pagado: evs.filter((x) => x.fecha < a.inicio).reduce((s, x) => s + x.importe, 0),
    ahorroMes,
    ahorroNecesario: ahorroMes + extra,
    ahorroMaximo: r.ingresoRecurrente - r.gastoFijoMes - r.aportMes,
    falta: huecos[peor],
    mesFalta: f[peor].ym,
    sobraFinal: margenes[margenes.length - 1],
    margenMinimo: margenes[justo],
    mesMinimo: f[justo].ym,
    disponible: fondosEn(f[f.length - 1].ym),
  }
}

/** Value an asset should show at the end of ym if only the planned sales had happened. */
export function valorTrasVentas(e: Estado, x: Activo, ym: string): number {
  return x.valor - ventasActivos(e).filter((v) => v.activo.id === x.id && v.fecha <= ym).reduce((s, v) => s + v.importe, 0)
}

/** Record the real balances at the end of ym and restart the forecast from the following month. */
export function cerrarMes(e: Estado, ym: string, valores: Record<string, number>): Estado {
  const a = e.ajustes
  const n = Math.max(0, mesesEntre(a.inicio, ym) + 1)
  const anterior = e.cierres?.find((c) => c.ym === ym)
  const previsto = n > 0 ? flujo(e, n)[n - 1].efectivo : anterior?.previsto ?? null
  const inicio = sumarMeses(a.inicio, n)
  const y0 = Number(a.inicio.slice(0, 4))
  const y1 = Number(inicio.slice(0, 4))
  const centimos = (x: number) => Math.round(x * 100) / 100
  const nuevo: Estado = {
    ...e,
    ajustes: { ...a, inicio },
    activos: e.activos.map((x) => ({ ...x, valor: valores[x.id] ?? (x.tipo === 'bien' && !(x.desde && x.desde > a.inicio) ? valorBien(x, inicio, a.inicio) : x.valor) })),
    // Raises already due by the new start month become the current amount, so moving the start does not undo them.
    ingresos: y1 > y0 ? e.ingresos.map((i) => (i.crece ? { ...i, importe: centimos(i.importe * (1 + a.subidaSalario / 100) ** (y1 - y0)) } : i)) : e.ingresos,
    gastos:
      n === 0
        ? e.gastos
        : e.gastos.map((g) => {
            const modo = g.indexa ?? (g.categoria === 'Vivienda' ? 'alquiler' : 'ipc')
            if (modo === 'ninguna') return g
            if (modo === 'alquiler') return { ...g, importe: centimos(g.importe * factorGasto(g, e, inicio, n)) }
            return { ...g, anoBase: g.anoBase ?? y0 }
          }),
  }
  const r = resumir(nuevo)
  const cierre: Cierre = {
    ym,
    efectivo: r.efectivo,
    previsto,
    disponible: r.liquidoInvertido,
    pension: nuevo.activos.filter((x) => x.tipo === 'pension').reduce((s, x) => s + x.valor, 0),
    ahorroNecesario: planCasa(nuevo)?.ahorroNecesario ?? null,
  }
  return { ...nuevo, cierres: [...(e.cierres ?? []).filter((c) => c.ym !== ym), cierre].sort((x, y) => x.ym.localeCompare(y.ym)) }
}
