import { planCasa } from './calc'
import { eur } from './format'
import { uid, type Estado } from './types'

export interface Consejo {
  id: string
  titulo: string
  detalle: string
  /** Dato real que se pide al darlo por hecho. Sin él, se aplica directamente. */
  campo?: { label: string; inicial: number }
  /** € al mes que reduce lo que falta por ahorrar, con el valor inicial. Null: corrige un dato. */
  mejora: number | null
  aplicar: (e: Estado, valor: number) => Estado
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

  for (const p of e.prestamos ?? []) {
    if (!/pignorad/i.test(p.nombre)) continue
    // The pledged investment is the one whose provider is named in the loan.
    for (const x of e.activos.filter((x) => x.liquido && x.tipo !== 'efectivo' && x.tipo !== 'bien')) {
      const marca = x.nombre.match(/\(([^)]+)\)/)?.[1]
      if (!marca || !p.nombre.toLowerCase().includes(marca.toLowerCase())) continue
      const id = `pignorado-${x.id}`
      correcciones.add(id)
      l.push({
        id,
        titulo: `No contar con ${x.nombre}`,
        detalle: `Garantiza un préstamo, así que no puedes venderlo libremente. Ahora suma ${eur(x.valor)} a lo que puedes vender.`,
        aplicar: (s) => ({ ...s, activos: s.activos.map((y) => (y.id === x.id ? { ...y, liquido: false } : y)) }),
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
    .filter((c) => c.mejora == null || c.mejora >= 1)
    .sort((x, y) => (y.mejora ?? Infinity) - (x.mejora ?? Infinity))
}
