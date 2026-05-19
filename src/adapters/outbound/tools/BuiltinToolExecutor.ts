import { z } from 'zod'
import { readFile } from 'node:fs/promises'
import { join, resolve, normalize } from 'node:path'
import type { ToolExecutorPort } from '../../../application/ports/outbound/ToolExecutorPort.js'
import type { ToolDefinition } from '../../../domain/Tool.js'

const DOCS_DIR = resolve(process.cwd(), 'docs')

const definitions: ToolDefinition[] = [
  {
    name: 'get_weather',
    description: 'Retourne la météo actuelle pour une ville. Utilise une API publique.',
    inputSchema: {
      type: 'object',
      required: ['city'],
      properties: { city: { type: 'string', description: 'Nom de la ville (ex: Paris, Lyon, Bordeaux)' } }
    }
  },
  {
    name: 'calculator',
    description: 'Évalue une expression mathématique simple (ex: "2 + 3 * 4", "sqrt(16)").',
    inputSchema: {
      type: 'object',
      required: ['expression'],
      properties: { expression: { type: 'string', description: 'Expression mathématique à évaluer' } }
    }
  },
  {
    name: 'get_datetime',
    description: "Retourne la date et l'heure actuelle.",
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'read_local_file',
    description: "Lit le contenu d'un fichier dans le dossier ./docs du projet.",
    inputSchema: {
      type: 'object',
      required: ['filename'],
      properties: { filename: { type: 'string', description: 'Nom du fichier dans ./docs (ex: "notes.md")' } }
    }
  }
]

const argSchemas: Record<string, z.ZodTypeAny> = {
  get_weather: z.object({ city: z.string().min(1) }),
  calculator: z.object({ expression: z.string().min(1) }),
  get_datetime: z.object({}).passthrough(),
  read_local_file: z.object({ filename: z.string().min(1) })
}

async function get_weather(args: { city: string }): Promise<string> {
  const url = `https://wttr.in/${encodeURIComponent(args.city)}?format=%C+%t+%h+humidité`
  const res = await fetch(url, { signal: AbortSignal.timeout(5000) })
  if (!res.ok) throw new Error(`Météo indisponible pour ${args.city}`)
  return res.text()
}

function calculator(args: { expression: string }): string {
  const safe = /^[\d\s+\-*/().^%,a-z]+$/i
  if (!safe.test(args.expression)) throw new Error(`Expression non autorisée: ${args.expression}`)
  const mathFn = new Function(
    'Math',
    `"use strict"; return (${args.expression
      .replace(/\^/g, '**')
      .replace(/sqrt/g, 'Math.sqrt')
      .replace(/abs/g, 'Math.abs')
      .replace(/floor/g, 'Math.floor')
      .replace(/ceil/g, 'Math.ceil')
      .replace(/round/g, 'Math.round')
      .replace(/pi/gi, 'Math.PI')
    })`
  ) as (math: typeof Math) => number
  const result = mathFn(Math)
  if (typeof result !== 'number' || !isFinite(result)) throw new Error('Résultat invalide')
  return String(result)
}

function get_datetime(): string {
  return new Date().toLocaleString('fr-FR', { timeZone: 'Europe/Paris' })
}

async function read_local_file(args: { filename: string }): Promise<string> {
  const target = normalize(join(DOCS_DIR, args.filename))
  if (!target.startsWith(DOCS_DIR + '/') && target !== DOCS_DIR) {
    throw new Error(`Accès refusé : ${args.filename} est en dehors de ./docs`)
  }
  const content = await readFile(target, 'utf8')
  return content.slice(0, 4000)
}

const implementations: Record<string, (args: Record<string, unknown>) => Promise<string> | string> = {
  get_weather: (a) => get_weather(a as { city: string }),
  calculator: (a) => calculator(a as { expression: string }),
  get_datetime: () => get_datetime(),
  read_local_file: (a) => read_local_file(a as { filename: string })
}

export class BuiltinToolExecutor implements ToolExecutorPort {
  getDefinitions(): ToolDefinition[] {
    return definitions
  }

  async execute(name: string, rawArgs: Record<string, unknown>): Promise<string> {
    const schema = argSchemas[name]
    if (!schema) throw new Error(`Tool inconnu: ${name}`)

    const parsed = schema.safeParse(rawArgs)
    if (!parsed.success) {
      throw new Error(`Arguments invalides pour ${name}: ${parsed.error.message}`)
    }

    return String(await implementations[name](parsed.data as Record<string, unknown>))
  }
}
