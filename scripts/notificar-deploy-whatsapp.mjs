#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const DEFAULT_NOTIFY_NUMBER = '5511966239122';
const DEFAULT_NOTIFY_NAME = 'Gabriel Campagnoli';
const MAX_COMMITS_LISTED = 12;
const MAX_FILES_LISTED = 10;

function loadEnvFile(filePath) {
  if (!existsSync(filePath)) return;
  const content = readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let value = line.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env) || !process.env[key]) {
      process.env[key] = value;
    }
  }
}

function runGit(args) {
  try {
    return execFileSync('git', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

function isZeroSha(sha) {
  return !sha || /^0+$/.test(sha);
}

function formatDateTimeBRT(date = new Date()) {
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

function collectGitChanges() {
  const afterSha = process.env.DEPLOY_COMMIT_SHA?.trim() || runGit(['rev-parse', 'HEAD']);
  const beforeSha = process.env.DEPLOY_BEFORE_SHA?.trim() || '';
  const shortSha = afterSha ? afterSha.slice(0, 7) : 'desconhecido';
  const branch =
    process.env.DEPLOY_BRANCH?.trim() ||
    runGit(['rev-parse', '--abbrev-ref', 'HEAD']) ||
    'master';
  const author =
    process.env.DEPLOY_AUTHOR?.trim() ||
    runGit(['log', '-1', '--pretty=format:%an']) ||
    'desconhecido';

  let commitRange = '';
  if (!isZeroSha(beforeSha) && afterSha && runGit(['cat-file', '-t', beforeSha]) === 'commit') {
    commitRange = `${beforeSha}..${afterSha}`;
  }

  const recordSep = '\x1e';
  const fieldSep = '\x1f';
  const logArgs = commitRange
    ? ['log', commitRange, `--pretty=format:%h${fieldSep}%s${fieldSep}%b${recordSep}`]
    : ['log', '-1', `--pretty=format:%h${fieldSep}%s${fieldSep}%b${recordSep}`];

  const rawLog = runGit(logArgs);
  const commits = rawLog
    .split(recordSep)
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const [hash = '', subject = '', body = ''] = entry.split(fieldSep);
      const cleanedBodyLines = body
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !l.toLowerCase().startsWith('co-authored-by:'));
      return {
        hash: hash.trim(),
        subject: subject.trim(),
        details: cleanedBodyLines.slice(0, 4),
      };
    });

  let shortStat = '';
  let changedFiles = [];

  if (commitRange) {
    shortStat = runGit(['diff', '--shortstat', commitRange]);
    const filesRaw = runGit(['diff', '--name-status', commitRange]);
    changedFiles = filesRaw ? filesRaw.split(/\r?\n/).filter(Boolean) : [];
  } else if (afterSha) {
    shortStat = runGit(['show', '--shortstat', '--pretty=format:', afterSha]);
    const filesRaw = runGit(['show', '--name-status', '--pretty=format:', afterSha]);
    changedFiles = filesRaw ? filesRaw.split(/\r?\n/).filter(Boolean) : [];
  }

  return {
    afterSha,
    shortSha,
    branch,
    author,
    commits,
    shortStat: shortStat.trim(),
    changedFiles,
  };
}

function translateStatusCode(code) {
  if (code.startsWith('A')) return 'Novo';
  if (code.startsWith('M')) return 'Modificado';
  if (code.startsWith('D')) return 'Removido';
  if (code.startsWith('R')) return 'Renomeado';
  return code;
}

function translateShortStat(shortStat) {
  if (!shortStat) return '';
  return shortStat
    .replace(/(\d+)\s+files?\s+changed/i, '$1 arquivo(s) alterado(s)')
    .replace(/(\d+)\s+insertions?\(\+\)/i, '+$1 linhas')
    .replace(/(\d+)\s+deletions?\(-\)/i, '-$1 linhas');
}

function buildMessage() {
  const status = (process.env.DEPLOY_STATUS || 'success').trim().toLowerCase();
  const notifyName = (process.env.DEPLOY_NOTIFY_NAME || DEFAULT_NOTIFY_NAME).trim();
  const trigger = (process.env.DEPLOY_TRIGGER || 'push').trim();
  const runUrl = (process.env.DEPLOY_RUN_URL || '').trim();
  const summaryOverride = (process.env.DEPLOY_SUMMARY_OVERRIDE || '').trim();
  const info = collectGitChanges();

  let header = '🚀 *ACHADINHOS DA TATA — DEPLOY CONCLUÍDO* ✅';
  let statusLine = '✅ *Status:* Deploy realizado com sucesso na VPS!';
  let footer = 'Sistema atualizado e operacional! 🛍️✨';

  if (status === 'failure' || status === 'failed') {
    header = '🚨 *ACHADINHOS DA TATA — FALHA NO DEPLOY* ❌';
    statusLine = '❌ *Status:* O deploy falhou na VPS. Verifique os logs abaixo.';
    footer = 'Ação necessária: confira o log do workflow para corrigir o erro. 🛠️';
  } else if (status === 'cancelled' || status === 'canceled') {
    header = '⚠️ *ACHADINHOS DA TATA — DEPLOY CANCELADO* ⚠️';
    statusLine = '⚠️ *Status:* O deploy foi cancelado antes de finalizar.';
    footer = 'Nenhuma alteração final foi confirmada neste ciclo.';
  }

  const triggerLabel =
    trigger === 'workflow_dispatch'
      ? 'Execução manual'
      : trigger === 'push'
        ? 'Push automático'
        : trigger;

  const lines = [
    header,
    '',
    `Olá, ${notifyName}!`,
    '',
    statusLine,
    `🌿 *Branch:* ${info.branch}`,
    `🔖 *Commit:* \`${info.shortSha}\``,
    `👤 *Autor:* ${info.author}`,
    `⚡ *Gatilho:* ${triggerLabel}`,
    `🕒 *Horário:* ${formatDateTimeBRT()} (BRT)`,
    '',
    '📋 *O que foi feito:*',
  ];

  if (summaryOverride) {
    lines.push(summaryOverride);
  } else if (info.commits.length > 0) {
    const visibleCommits = info.commits.slice(0, MAX_COMMITS_LISTED);
    visibleCommits.forEach((c, idx) => {
      lines.push(`${idx + 1}. *${c.subject}* (\`${c.hash}\`)`);
      for (const detail of c.details) {
        lines.push(`   • ${detail}`);
      }
    });
    if (info.commits.length > MAX_COMMITS_LISTED) {
      lines.push(`   ... e mais ${info.commits.length - MAX_COMMITS_LISTED} commit(s).`);
    }
  } else {
    lines.push('• Redeploy da versão atual em produção.');
  }

  if (info.changedFiles.length > 0) {
    lines.push('');
    const statText = translateShortStat(info.shortStat);
    lines.push(
      statText
        ? `📁 *Arquivos alterados:* ${statText}`
        : `📁 *Arquivos alterados:* ${info.changedFiles.length} arquivo(s)`,
    );

    const visibleFiles = info.changedFiles.slice(0, MAX_FILES_LISTED);
    for (const fileLine of visibleFiles) {
      const parts = fileLine.split('\t');
      const code = parts[0] || '';
      const filePath = parts.length >= 3 ? `${parts[1]} → ${parts[2]}` : (parts[1] || fileLine);
      lines.push(`   • [${translateStatusCode(code)}] ${filePath}`);
    }
    if (info.changedFiles.length > MAX_FILES_LISTED) {
      lines.push(`   • ... e mais ${info.changedFiles.length - MAX_FILES_LISTED} arquivo(s).`);
    }
  }

  if (runUrl) {
    lines.push('');
    lines.push(`🔗 *Logs do Deploy:* ${runUrl}`);
  }

  lines.push('');
  lines.push(footer);

  return lines.join('\n');
}

function sanitizeNumber(raw) {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return DEFAULT_NOTIFY_NUMBER;
  if (cleaned.includes('@')) return cleaned;
  return cleaned.replace(/\D/g, '') || DEFAULT_NOTIFY_NUMBER;
}

async function sendWhatsAppMessage(text) {
  const baseUrl = (process.env.EVOLUTION_API_URL || '').trim().replace(/\/+$/, '');
  const apiKey = (process.env.EVOLUTION_API_KEY || '').trim();
  const instance = (
    process.env.EVOLUTION_INSTANCE ||
    process.env.EVOLUTION_INSTANCE_NAME ||
    ''
  ).trim();
  const number = sanitizeNumber(process.env.DEPLOY_NOTIFY_NUMBER || DEFAULT_NOTIFY_NUMBER);

  if (!baseUrl || !apiKey || !instance) {
    throw new Error(
      'Variáveis da Evolution API ausentes (EVOLUTION_API_URL, EVOLUTION_API_KEY, EVOLUTION_INSTANCE).',
    );
  }

  const endpoint = `${baseUrl}/message/sendText/${encodeURIComponent(instance)}`;
  console.log(`Enviando notificação de deploy para ${number} via Evolution API (${instance})...`);

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: apiKey,
    },
    body: JSON.stringify({
      number,
      text,
      delay: 1200,
    }),
    signal: AbortSignal.timeout(15000),
  });

  const bodyText = await response.text().catch(() => '');
  if (!response.ok) {
    throw new Error(`Evolution API retornou HTTP ${response.status}: ${bodyText.slice(0, 300)}`);
  }

  console.log(`Notificação de deploy enviada com sucesso para +${number}!`);
}

async function main() {
  const args = process.argv.slice(2);
  const isDryRun = args.includes('--dry-run');
  const printOnly = args.includes('--print-message');
  const writeFileArgIdx = args.indexOf('--write-file');
  const outputPath = writeFileArgIdx >= 0 ? args[writeFileArgIdx + 1] : '';

  if (!process.env.CI) {
    loadEnvFile(resolve(process.cwd(), '.env.local'));
    loadEnvFile(resolve(process.cwd(), '.env'));
  }

  const message = buildMessage();

  if (outputPath) {
    writeFileSync(outputPath, message, 'utf8');
  }

  if (printOnly) {
    process.stdout.write(message);
    return;
  }

  if (isDryRun) {
    console.log('=== PRÉVIA DA MENSAGEM (DRY-RUN) ===\n');
    console.log(message);
    console.log('\n=== FIM DA PRÉVIA ===');
    return;
  }

  await sendWhatsAppMessage(message);
}

main().catch((err) => {
  console.error('[notificar-deploy-whatsapp] Erro:', err instanceof Error ? err.message : err);
  process.exit(1);
});
