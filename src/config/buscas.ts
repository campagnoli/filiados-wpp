export const DESCONTO_MINIMO_PERCENTUAL = 15;

export const TERMOS_BUSCA: readonly string[] = [
  'smart tv',
  'fone bluetooth',
  'air fryer',
  'ssd',
  'aspirador robo',
  'notebook',
  'monitor gamer',
  'cafeteira expresso',
];

/**
 * Seleciona um subconjunto rotativo de termos com base no minuto atual
 * para manter cada execução de cron rápida (< 10s).
 */
export function selecionarTermosDoCiclo(quantidade = 2): string[] {
  if (quantidade <= 0 || TERMOS_BUSCA.length === 0) {
    return [];
  }

  if (quantidade >= TERMOS_BUSCA.length) {
    return [...TERMOS_BUSCA];
  }

  const minutoAtual = new Date().getMinutes();
  const inicio = (minutoAtual * quantidade) % TERMOS_BUSCA.length;
  const selecionados: string[] = [];

  for (let i = 0; i < quantidade; i++) {
    selecionados.push(TERMOS_BUSCA[(inicio + i) % TERMOS_BUSCA.length]);
  }

  return selecionados;
}
