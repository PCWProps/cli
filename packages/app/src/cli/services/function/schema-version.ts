import {AbortError} from '@shopify/cli-kit/node/error'
import {fileExists, readFile} from '@shopify/cli-kit/node/fs'
import {joinPath} from '@shopify/cli-kit/node/path'
import {outputContent, outputToken} from '@shopify/cli-kit/node/output'

/**
 * Marker used in the leading comments of `schema.graphql` to record the
 * `api_version` the schema was fetched for. Format: `# api_version: <version>`.
 */
export const SCHEMA_VERSION_MARKER_PREFIX = '# api_version: '

/**
 * Prepends a versioned header to a schema definition. The header documents
 * which `api_version` the schema was generated for so subsequent builds can
 * detect when the on-disk schema is stale.
 */
export function prependSchemaVersionHeader(definition: string, apiVersion: string): string {
  return `${SCHEMA_VERSION_MARKER_PREFIX}${apiVersion}\n\n${definition}`
}

/**
 * Reads the `api_version` recorded in the leading comments of a schema file.
 * Returns `undefined` if the file does not have the marker (e.g. legacy files
 * generated before this header existed, or hand-authored schemas).
 */
export async function readSchemaApiVersion(filePath: string): Promise<string | undefined> {
  if (!(await fileExists(filePath))) {
    return undefined
  }

  const contents = await readFile(filePath)
  // Only inspect the leading comment block — bail out as soon as we see a
  // non-comment, non-empty line so we don't scan the whole SDL.
  for (const line of contents.split(/\r?\n/)) {
    if (line.startsWith(SCHEMA_VERSION_MARKER_PREFIX)) {
      return line.slice(SCHEMA_VERSION_MARKER_PREFIX.length)
    }
    if (!line.startsWith('#')) break
  }
  return undefined
}

/**
 * Validates that `<extension>/schema.graphql` matches the `api_version`
 * declared in the extension TOML. Throws an `AbortError` with a remediation
 * pointing at `shopify app function schema` when the on-disk schema is stale.
 *
 * Silently no-ops when:
 *   - the schema file does not exist (handled by codegen / out of scope here)
 *   - the schema file has no version marker (legacy file — we don't want to
 *     break existing setups)
 */
interface ValidateSchemaApiVersionOptions {
  directory: string
  localIdentifier: string
  apiVersion: string
}

export async function validateSchemaApiVersion({
  directory,
  localIdentifier,
  apiVersion,
}: ValidateSchemaApiVersionOptions): Promise<void> {
  const schemaPath = joinPath(directory, 'schema.graphql')
  const versionFromSchema = await readSchemaApiVersion(schemaPath)
  if (versionFromSchema === undefined) return
  if (versionFromSchema === apiVersion) return

  throw new AbortError(
    outputContent`The ${outputToken.cyan(
      'schema.graphql',
    )} file for ${outputToken.yellow(localIdentifier)} was generated for api_version ${outputToken.yellow(
      versionFromSchema,
    )} but your function is now on api_version ${outputToken.yellow(apiVersion)}.`,
    outputContent`Run ${outputToken.genericShellCommand('shopify app function schema')} to refresh it.`,
  )
}
