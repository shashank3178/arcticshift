type StreamInput = Record<string, unknown>;

const modes: Record<string, string> = {
  full_refresh_append: 'full_refresh_append',
  full_refresh_overwrite: 'full_refresh_overwrite',
  full_refresh_overwrite_deduped: 'full_refresh_overwrite_deduped',
  incremental_append: 'incremental_append',
  incremental_deduped_history: 'incremental_deduped_history',
};

/**
 * The public v1 API represents each sync mode as one enum value
 * (for example "full_refresh_append"), not separate syncMode and
 * destinationSyncMode properties.
 */
export function buildConfiguredStreams(streams: StreamInput[]) {
  if (!streams.length) throw new Error('Select at least one stream.');
  return streams.map((entry, index) => {
    const name = String(entry.name ?? '').trim();
    const namespace = entry.namespace == null ? undefined : String(entry.namespace);
    const syncMode = modes[String(entry.syncMode ?? '')];
    const sourceDefinedCursorField = entry.sourceDefinedCursorField === true;
    if (!name || !syncMode) throw new Error(`Stream ${index + 1} is missing a name or has an unsupported sync mode.`);

    const cursorField = Array.isArray(entry.cursorField) ? entry.cursorField.map(String) : [];
    const primaryKey = Array.isArray(entry.primaryKey)
      ? entry.primaryKey.map(value => Array.isArray(value) ? value.map(String) : [String(value)])
      : [];

    if (syncMode.startsWith('incremental_') && cursorField.length === 0 && !sourceDefinedCursorField) {
      throw new Error(`Incremental stream "${name}" requires a cursor field.`);
    }
    if (syncMode === 'incremental_deduped_history' && primaryKey.length === 0 && !sourceDefinedCursorField) {
      throw new Error(`Deduplicated stream "${name}" requires a primary key.`);
    }

    return {
      name,
      ...(namespace ? { namespace } : {}),
      syncMode,
      ...(syncMode.startsWith('incremental_') && sourceDefinedCursorField ? { sourceDefinedCursorField: true } : {}),
      ...(cursorField.length && !sourceDefinedCursorField ? { cursorField } : {}),
      ...(primaryKey.length && !sourceDefinedCursorField ? { primaryKey } : {}),
    };
  });
}
