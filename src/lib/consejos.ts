import { cuadroPrestamo, pendienteAntesDe, planCasa } from './calc'
import { eur } from './format'
import { uid, type Activo, type Estado, type Prestamo } from './types'

export interface Consejo {
  id: string
  titulo: string
  detalle: string
  /** Dato real que se pide al darlo por hecho. Sin él, se aplica directamente. */
  campo?: { label: string; inicial: number }
  /** € al mes que reduce lo que falta por ahorrar, con el valor inicial. Null: corrige un dato. */
  mejora: number | null
  /** Consejo que se muestra aunque no reduzca lo que falta por ahorrar. */
  etiqueta?: string
  aplicar: (e: Estado, valor: number) => Estado
}

export interface Garantia {
  prestamo: Prestamo
  activo: Activo
  deuda: number
  /** Mes en que la deuda baja hasta el valor actual de la cartera; null si ya la cubre. */
  cubre: string | null
}

/** Investments pledged as collateral: the one whose provider is named in a loan marked as pledged. */
export function garantias(e: Estado): Garantia[] {
  return (e.prestamos ?? [])
    .filter((p) => /pignorad/i.test(p.nombre))
    .flatMap((prestamo) => {
      const activo = e.activos.find((x) => {
        const marca = x.nombre.match(/\(([^)]+)\)/)?.[1]
        return x.tipo !== 'efectivo' && x.tipo !== 'bien' && !!marca && prestamo.nombre.toLowerCase().includes(marca.toLowerCase())
      })
      const deuda = pendienteAntesDe(prestamo, e.ajustes.inicio)
      if (!activo || deuda < 1) return []
      const cubre = activo.valor >= deuda ? null : cuadroPrestamo(prestamo).meses.find((m) => m.ym >= e.ajustes.inicio && m.pendiente <= activo.valor)?.ym ?? null
      return [{ prestamo, activo, deuda, cubre }]
    })
}

const faltaMes = (e: Estado) => {
  const c = planCasa(e)
  return c ? c.ahorroNecesario - c.ahorroMes : 0
}

/** Open tips for the house plan. Accepting one changes the data, so the plan takes it into account. */
export function consejosCasa(e: Estado): Consejo[] {
  const l: Omit<Consejo, 'mejora'>[] = []
  const correcciones = new Set<string>()
  const falta = faltaMes(e)

  for (const { prestamo: p, activo: x, deuda } of garantias(e)) {
    if (x.liquido) {
      const id = `pignorado-${x.id}`
      correcciones.add(id)
      l.push({
        id,
        titulo: `No contar con ${x.nombre}`,
        detalle: `Garantiza un préstamo, así que no puedes venderlo libremente. Ahora suma ${eur(x.valor)} a lo que puedes vender.`,
        aplicar: (s) => ({ ...s, activos: s.activos.map((y) => (y.id === x.id ? { ...y, liquido: false } : y)) }),
      })
    } else if (x.valor >= deuda) {
      l.push({
        id: `cancelar-${p.id}`,
        titulo: `Cancelar ${p.nombre}`,
        detalle: `${x.nombre} vale ${eur(x.valor)} y debes ${eur(deuda)}: ya cubre la deuda. Resta impuestos y comisiones antes de decidir. Al darlo por hecho, salen el préstamo y la cartera, y lo que sobre va a tu cuenta.`,
        campo: { label: 'Lo que te quedó en la cuenta', inicial: Math.round(x.valor - deuda) },
        etiqueta: 'La cartera cubre la deuda',
        aplicar: (s, v) => {
          const cuenta = s.activos.find((y) => y.tipo === 'efectivo')
          const activos = s.activos.filter((y) => y.id !== x.id)
          return {
            ...s,
            prestamos: (s.prestamos ?? []).filter((y) => y.id !== p.id),
            activos: cuenta
              ? activos.map((y) => (y.id === cuenta.id ? { ...y, valor: Math.round((y.valor + v) * 100) / 100 } : y))
              : [...activos, { id: uid(), nombre: 'Cuenta', valor: v, tipo: 'efectivo', liquido: true }],
          }
        },
      })
    }
  }

  if (falta >= 1) {
    for (const x of e.activos.filter((x) => x.tipo === 'bien' && x.liquido && x.valor > 0)) {
      const moto = /moto|honda|yamaha/i.test(x.nombre)
      l.push({
        id: `vender-${x.id}`,
        titulo: `Vender ${x.nombre}`,
        detalle: `Entra en la cuenta y se quita de tu patrimonio${moto ? ', junto con el seguro de la moto' : ''}.`,
        campo: { label: 'Precio de venta', inicial: x.valor },
        aplicar: (s, v) => ({
          ...s,
          activos: s.activos.filter((y) => y.id !== x.id),
          gastos: moto ? s.gastos.filter((g) => !(g.categoria === 'Seguros' && /moto/i.test(g.nombre))) : s.gastos,
          eventos: [...s.eventos, { id: uid(), nombre: `Venta ${x.nombre}`, importe: v, fecha: s.ajustes.inicio, tipo: 'ingreso' }],
        }),
      })
    }
    for (const g of e.gastos.filter((g) => g.frecuencia === 'mensual' && !g.hasta && (g.categoria === 'Internet y móvil' || g.categoria === 'Suscripciones'))) {
      const internet = g.categoria === 'Internet y móvil'
      const inicial = internet ? 30 : 0
      if (g.importe <= inicial) continue
      l.push({
        id: `precio-${g.id}`,
        titulo: internet ? `Buscar una tarifa más barata que ${g.nombre}` : `Bajar o quitar ${g.nombre}`,
        detalle: `Ahora pagas ${eur(g.importe)} al mes. El cálculo supone ${inicial ? `bajar a ${eur(inicial)}` : 'quitarlo'}.`,
        campo: { label: 'Lo que pagas ahora al mes', inicial },
        aplicar: (s, v) => ({ ...s, gastos: s.gastos.map((y) => (y.id === g.id ? { ...y, importe: v } : y)) }),
      })
    }
    for (const ap of e.aportaciones.filter((x) => (x.destino === 'pension' || x.destino === 'fondos') && (x.frecuencia ?? 'mensual') === 'mensual' && x.importe > 0)) {
      l.push({
        id: `aportacion-${ap.id}`,
        titulo: `Pausar ${ap.nombre}`,
        detalle: ap.destino === 'pension' ? 'Ese dinero se queda en la cuenta, pero pierdes la deducción en la renta. Los cálculos no la restan.' : 'Ese dinero se queda en la cuenta.',
        campo: { label: 'Lo que aportas ahora al mes', inicial: 0 },
        aplicar: (s, v) => ({ ...s, aportaciones: s.aportaciones.map((y) => (y.id === ap.id ? { ...y, importe: v } : y)) }),
      })
    }
    // A new id each time: more than one extra income can be added.
    l.push({
      id: `ingreso-${e.ingresos.length}`,
      titulo: 'Sumar un ingreso extra cada mes',
      detalle: 'Márcalo solo cuando ya lo cobres. Pon el importe neto, después de impuestos.',
      campo: { label: 'Neto al mes', inicial: Math.ceil(falta) },
      aplicar: (s, v) => ({ ...s, ingresos: [...s.ingresos, { id: uid(), nombre: 'Ingreso extra', importe: v, frecuencia: 'mensual', desde: s.ajustes.inicio }] }),
    })
  }

  return l
    .filter((c) => !e.consejos?.[c.id])
    .map((c) => ({ ...c, mejora: correcciones.has(c.id) ? null : falta - faltaMes(c.aplicar(e, c.campo?.inicial ?? 0)) }))
    .filter((c) => c.etiqueta || c.mejora == null || c.mejora >= 1)
    .sort((x, y) => (y.mejora ?? Infinity) - (x.mejora ?? Infinity))
}
