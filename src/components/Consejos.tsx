import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { consejosCasa, type Consejo } from '../lib/consejos'
import { eur } from '../lib/format'
import { Badge, Button, Card, Field, NumberInput, Section } from './ui'

/** Tips to close the gap: accept (changes the data) or dismiss (can be brought back). */
export default function Consejos() {
  const { estado, set } = useStore()
  const abiertos = useMemo(() => consejosCasa(estado), [estado])
  const [activo, setActivo] = useState<string | null>(null)
  const resueltos = Object.entries(estado.consejos ?? {})
  const hechos = resueltos.filter(([, c]) => c.estado === 'hecho')
  const descartados = resueltos.filter(([, c]) => c.estado === 'descartado')
  if (!abiertos.length && !resueltos.length) return null

  const hecho = (c: Consejo, valor: number) => {
    set((e) => ({ ...c.aplicar(e, valor), consejos: { ...e.consejos, [c.id]: { estado: 'hecho', titulo: c.titulo } } }))
    setActivo(null)
  }
  const descartar = (c: Consejo) => set((e) => ({ ...e, consejos: { ...e.consejos, [c.id]: { estado: 'descartado', titulo: c.titulo } } }))
  const recuperar = (id: string) =>
    set((e) => {
      const { [id]: _, ...resto } = e.consejos ?? {}
      return { ...e, consejos: resto }
    })

  return (
    <Section title="Cómo cubrir lo que falta" hint="Al marcar uno como hecho, la app cambia tus datos y recalcula el objetivo.">
      <Card className="p-0">
        <ul className="divide-y divide-line">
          {abiertos.map((c) => (
            <li key={c.id} className="flex flex-col gap-3 px-4 py-3 text-[13.5px]">
              <div className="flex items-start justify-between gap-3">
                <span className="min-w-0">
                  <span className="block font-medium">{c.titulo}</span>
                  <span className="block text-[12.5px] text-muted">{c.detalle}</span>
                </span>
                {c.etiqueta && !(c.mejora && c.mejora >= 1) ? <Badge tone="good">{c.etiqueta}</Badge> : c.mejora == null ? <Badge tone="warn">Corrige el plan</Badge> : <Badge tone="good">−{eur(c.mejora)}/mes</Badge>}
              </div>
              {activo === c.id && c.campo ? (
                <Confirmar campo={c.campo} onOk={(v) => hecho(c, v)} onCancelar={() => setActivo(null)} />
              ) : (
                <div className="flex gap-2">
                  <Button variant="outline" className="h-9 px-3" onClick={() => (c.campo ? setActivo(c.id) : hecho(c, 0))}>
                    {c.campo ? 'Ya está hecho' : 'Aplicar'}
                  </Button>
                  <Button variant="ghost" className="h-9 px-3" onClick={() => descartar(c)}>
                    Descartar
                  </Button>
                </div>
              )}
            </li>
          ))}
          {!abiertos.length && <li className="px-4 py-3 text-[13.5px] text-muted">No quedan consejos pendientes.</li>}
        </ul>
      </Card>
      {hechos.length > 0 && <p className="mt-2 text-[12.5px] text-muted">Hechos: {hechos.map(([, c]) => c.titulo).join(' · ')}</p>}
      {descartados.length > 0 && (
        <details className="mt-2 text-[12.5px] text-muted">
          <summary className="cursor-pointer">Descartados ({descartados.length})</summary>
          <ul className="mt-1 flex flex-col gap-1">
            {descartados.map(([id, c]) => (
              <li key={id} className="flex justify-between gap-3">
                <span>{c.titulo}</span>
                <button type="button" className="font-medium text-accent" onClick={() => recuperar(id)}>
                  Recuperar
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Section>
  )
}

function Confirmar({ campo, onOk, onCancelar }: { campo: { label: string; inicial: number }; onOk: (v: number) => void; onCancelar: () => void }) {
  const [v, setV] = useState(campo.inicial)
  return (
    <div className="flex flex-wrap items-end gap-2">
      <Field label={campo.label} className="w-48">
        <NumberInput id="consejo-valor" value={v} onChange={setV} />
      </Field>
      <Button className="h-10" onClick={() => onOk(v)}>
        Guardar
      </Button>
      <Button variant="ghost" className="h-10" onClick={onCancelar}>
        Cancelar
      </Button>
    </div>
  )
}
