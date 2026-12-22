export type Frecuencia = 'mensual' | 'trimestral' | 'anual'

export const CATEGORIAS = [
  'Vivienda',
  'Familia',
  'Suministros',
  'Internet y móvil',
  'Comida',
  'Transporte',
  'Seguros',
  'Suscripciones',
  'Salud y deporte',
  'Ocio',
  'Otros',
] as const
export type Categoria = (typeof CATEGORIAS)[number]

/** Categorías que se pueden recortar sin cambiar de vida (para recomendaciones). */
export const DISCRECIONALES: Categoria[] = ['Comida', 'Transporte', 'Suscripciones', 'Ocio', 'Otros', 'Salud y deporte']

export interface Ingreso {
  id: string
  nombre: string
  importe: number
  frecuencia: 'mensual' | 'anual'
  /** Mes de cobro (1-12) si es anual. */
  mes?: number
  /** Si sube cada enero con la subida salarial prevista. */
  crece?: boolean
  /** Primer mes en que se cobra (AAAA-MM). Sin valor: desde siempre. */
  desde?: string
  /** Último mes en que se cobra (AAAA-MM). Sin valor: sin fin. */
  hasta?: string
}

/** Cómo se actualiza un gasto con los años. */
export type Indexacion = 'ipc' | 'alquiler' | 'propia' | 'ninguna'

export interface Gasto {
  id: string
  nombre: string
  categoria: Categoria
  importe: number
  frecuencia: Frecuencia
  /** Mes de cargo (1-12) para gastos anuales. */
  mes?: number
  fijo?: boolean
  /** Importe mensual objetivo tras optimizar (opcional). */
  objetivo?: number
  /** Importe que tenía antes de marcar su recorte como hecho (para deshacerlo). */
  importeAntes?: number
  nota?: string
  /** Por defecto: alquiler para Vivienda, IPC para el resto. */
  indexa?: Indexacion
  /** % anual si indexa = 'propia'. */
  subida?: number
  /** Año al que corresponde el importe; sube a partir del siguiente. */
  anoBase?: number
  /** Primer mes en que se paga (AAAA-MM). Sin valor: desde siempre. */
  desde?: string
  /** Último mes en que se paga (AAAA-MM). Sin valor: sin fin. */
  hasta?: string
}

/** Pago anticipado de un préstamo: reduce el plazo (misma cuota) o la cuota (mismo plazo). */
export interface Amortizacion {
  id: string
  /** AAAA-MM */
  fecha: string
  importe: number
  modo: 'plazo' | 'cuota'
}

export interface Prestamo {
  id: string
  nombre: string
  capital: number
  /** TAE en %. */
  tae: number
  plazoMeses: number
  /** Mes de la primera cuota, AAAA-MM. */
  inicio: string
  /** Categoría en la que cuenta la cuota. */
  categoria: Categoria
  amortizaciones: Amortizacion[]
  nota?: string
}

export type Destino = 'fondos' | 'pension' | 'colchon' | 'piso'

export interface Aportacion {
  id: string
  nombre: string
  importe: number
  destino: Destino
  /** Por defecto, cada mes. */
  frecuencia?: 'mensual' | 'anual' | 'puntual'
  /** Mes (1-12) si es anual. */
  mes?: number
  /** Mes (AAAA-MM) si es puntual. */
  fecha?: string
}

export interface Evento {
  id: string
  nombre: string
  importe: number
  /** AAAA-MM */
  fecha: string
  tipo: 'gasto' | 'ingreso'
  /** Si el ingreso viene de vender (todo o parte de) un activo, lo vendido sale de la inversión ese mes. */
  activoId?: string
  /** Pago de la casa (cooperativa): sale de la cuenta pero sigue siendo patrimonio. */
  casa?: boolean
}

export type TipoActivo = 'indexado' | 'gestion-activa' | 'efectivo' | 'pension' | 'alternativo' | 'bien'

export interface Activo {
  id: string
  nombre: string
  valor: number
  tipo: TipoActivo
  /** Coste anual total en % (TER + gestión). */
  coste?: number
  liquido: boolean
  /** Solo efectivo: interés anual bruto (TAE, %) de la cuenta remunerada. */
  interes?: number
  /** Solo bienes (coche…): % de valor que pierde cada año. */
  depreciacion?: number
  /** Solo bienes: mes de compra (AAAA-MM). Antes no cuenta; desde ahí se deprecia. */
  desde?: string
}

export interface Ajustes {
  edad: number
  edadJubilacion: number
  /** Rentabilidad real anual en %, tres escenarios. */
  rentPes: number
  rentBase: number
  rentOpt: number
  subidaAlquiler: number
  tasaRetiro: number
  tipoMarginal: number
  precioPiso: number
  entradaPct: number
  gastosCompraPct: number
  colchonMeses: number
  tipoHipoteca: number
  plazoHipoteca: number
  gastosPropietarioMes: number
  mantenimientoPct: number
  usarFondosParaPiso: boolean
  /** Primer mes de la previsión, AAAA-MM. */
  inicio: string
  /** Subida salarial anual prevista (%), cada enero. */
  subidaSalario: number
  /** Inflación de los gastos corrientes (%), cada enero. */
  inflacionGastos: number
  /** Mes en que se actualiza el alquiler (aniversario del contrato). */
  mesSubidaAlquiler: number
  /** Años de previsión detallada. */
  anosPrevision: number
  /** Lo que quieres apartar cada mes a la cuenta remunerada (€). */
  objetivoAhorro: number
}

/** Escenario de la casa: se guarda, pero no cambia los datos reales. */
export interface Supuestos {
  /** Precio de la casa sin IVA. */
  precio: number
  hipotecaPct: number
  plazo: number
  /** Interés anual de la hipoteca, en %. */
  tipo: number
  /** Ahorro al mes con los precios de hoy. */
  ahorro: number
  /** Ingreso total de cada febrero (nómina + bonus), por año. */
  febrero: Record<string, number>
  venderBien: boolean
  cancelarPrestamo: boolean
}

/** Saldos reales apuntados al cerrar un mes, para comparar con lo previsto. */
export interface Cierre {
  /** AAAA-MM: saldos a final de ese mes. */
  ym: string
  efectivo: number
  /** Efectivo que preveía la app para ese mes; null en el saldo de partida. */
  previsto: number | null
  /** Fondos y acciones que se pueden vender. */
  disponible: number
  pension: number
  /** Ahorro mensual necesario tras apuntar estos saldos. */
  ahorroNecesario: number | null
}

export interface Estado {
  version: 1
  ingresos: Ingreso[]
  gastos: Gasto[]
  aportaciones: Aportacion[]
  eventos: Evento[]
  activos: Activo[]
  /** Préstamos con su cuadro de amortización (opcional en datos antiguos). */
  prestamos?: Prestamo[]
  /** Movimientos importados de extractos (solo en este navegador, cifrados). */
  movimientos?: import('./movimientos').Movimiento[]
  /** Cierres de mes apuntados, del más antiguo al más reciente. */
  cierres?: Cierre[]
  supuestos?: Supuestos
  /** Consejos ya resueltos, por id: aplicados a los datos o descartados. */
  consejos?: Record<string, { estado: 'hecho' | 'descartado'; titulo: string }>
  /** Pasos del plan de acción marcados como hechos (por id). */
  accionesHechas?: string[]
  ajustes: Ajustes
  actualizado: string
  /** Fecha de los datos publicados de los que parte este estado. */
  baseSeed?: string
}

export const AJUSTES_POR_DEFECTO: Ajustes = {
  edad: 45,
  edadJubilacion: 67,
  rentPes: 2,
  rentBase: 4,
  rentOpt: 6,
  subidaAlquiler: 2.5,
  tasaRetiro: 4,
  tipoMarginal: 45,
  precioPiso: 280000,
  entradaPct: 20,
  gastosCompraPct: 10,
  colchonMeses: 6,
  tipoHipoteca: 3,
  plazoHipoteca: 25,
  gastosPropietarioMes: 175,
  mantenimientoPct: 1,
  usarFondosParaPiso: false,
  inicio: '2026-11',
  subidaSalario: 1,
  inflacionGastos: 2.5,
  mesSubidaAlquiler: 11,
  anosPrevision: 1,
  objetivoAhorro: 1500,
}

export const uid = () => Math.random().toString(36).slice(2, 10)
