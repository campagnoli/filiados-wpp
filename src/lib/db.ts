import postgres, { type Sql } from 'postgres';

declare global {
  var __filiadosPgSql: Sql | undefined;
}

function createPgClient(): Sql {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new Error('Variável de ambiente DATABASE_URL não configurada.');
  }

  return postgres(databaseUrl, {
    max: 5,
    idle_timeout: 20,
    connect_timeout: 10,
    prepare: true,
    types: {
      int8: {
        to: 20,
        from: [20],
        serialize: (x: number | string) => String(x),
        parse: (x: string) => Number(x),
      },
      numeric: {
        to: 1700,
        from: [1700],
        serialize: (x: number | string) => String(x),
        parse: (x: string) => Number(x),
      },
      timestamptz: {
        to: 1184,
        from: [1184],
        serialize: (x: Date | string) =>
          x instanceof Date ? x.toISOString() : String(x),
        parse: (x: string) => new Date(x).toISOString(),
      },
    },
  });
}

export function getSql(): Sql {
  if (!globalThis.__filiadosPgSql) {
    globalThis.__filiadosPgSql = createPgClient();
  }
  return globalThis.__filiadosPgSql;
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}
