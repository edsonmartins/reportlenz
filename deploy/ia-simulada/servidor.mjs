// Provedor de IA SIMULADO para o E2E do copiloto (copiloto-no-editor/5.3, ADR-029).
// Fala o subconjunto de /v1/chat/completions que o ClienteDeInferencia usa:
// stream:true com tools. Só sobe com `--profile e2e` no compose de homologação.
// Roteiro determinístico pela última mensagem do usuário:
//   - depois de um resultado de ferramenta → texto final e finish_reason=stop;
//   - "título"   → inserir_elemento de um staticText "TÍTULO E2E" no title;
//   - "clientes" → inserir_elemento com queryString (o servidor recusa: anti-Pull);
//   - outro      → só texto.
import { createServer } from 'node:http';

const PORTA = Number(process.env.PORTA ?? 8099);

/** Última mensagem do usuário que não seja o estado do relatório (que o servidor põe no fim). */
function ultimoPedido(mensagens) {
  for (let i = mensagens.length - 1; i >= 0; i--) {
    const m = mensagens[i];
    if (m.role === 'tool') return { depoisDeFerramenta: true, texto: '' };
    if (m.role === 'user' && !String(m.content).startsWith('Estado ATUAL')) {
      return { depoisDeFerramenta: false, texto: String(m.content) };
    }
  }
  return { depoisDeFerramenta: false, texto: '' };
}

function chamada(argumentos) {
  return { index: 0, id: 'chamada-e2e', type: 'function', function: { name: 'inserir_elemento', arguments: JSON.stringify(argumentos) } };
}

function roteiro(corpo) {
  const { depoisDeFerramenta, texto } = ultimoPedido(corpo.messages ?? []);
  if (depoisDeFerramenta) return { texto: 'Pronto: inseri o título.', chamadas: [] };
  if (/t[íi]tulo/i.test(texto)) {
    return {
      texto: 'Vou inserir o título.',
      chamadas: [chamada({
        banda: 'title',
        elemento_json: JSON.stringify({ kind: 'staticText', bounds: { x: 0, y: 0, width: 200, height: 20 }, text: 'TÍTULO E2E', style: { bold: true } }),
      })],
    };
  }
  if (/clientes/i.test(texto)) {
    return {
      texto: '',
      chamadas: [chamada({
        banda: 'detail[0]',
        elemento_json: JSON.stringify({ kind: 'textField', bounds: { x: 0, y: 0, width: 100, height: 16 }, expression: '$F{x}', queryString: 'SELECT * FROM clientes' }),
      })],
    };
  }
  return { texto: 'Posso ajudar a montar o relatório. O que você quer mudar?', chamadas: [] };
}

function pedaco(delta, extra = {}) {
  return `data: ${JSON.stringify({ choices: [{ index: 0, delta, ...extra }] })}\n\n`;
}

createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/saude') {
    res.writeHead(200).end('ok');
    return;
  }
  if (req.method !== 'POST' || !req.url?.endsWith('/chat/completions')) {
    res.writeHead(404).end();
    return;
  }
  let bruto = '';
  req.on('data', (c) => (bruto += c));
  req.on('end', () => {
    const corpo = JSON.parse(bruto || '{}');
    if (!Array.isArray(corpo.tools) || corpo.tools.length === 0 || corpo.stream !== true) {
      res.writeHead(400, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: { message: 'esperado stream com tools' } }));
      return;
    }
    const { texto, chamadas } = roteiro(corpo);
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    // Em pedaços, como um provedor real: o texto em duas partes, a chamada com argumentos fatiados.
    if (texto) {
      const meio = Math.ceil(texto.length / 2);
      res.write(pedaco({ content: texto.slice(0, meio) }));
      res.write(pedaco({ content: texto.slice(meio) }));
    }
    for (const c of chamadas) {
      const args = c.function.arguments;
      res.write(pedaco({ tool_calls: [{ ...c, function: { name: c.function.name, arguments: args.slice(0, 20) } }] }));
      res.write(pedaco({ tool_calls: [{ index: c.index, function: { arguments: args.slice(20) } }] }));
    }
    res.write(pedaco({}, { finish_reason: chamadas.length ? 'tool_calls' : 'stop' }));
    res.write(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 100, completion_tokens: 10 } })}\n\n`);
    res.end('data: [DONE]\n\n');
  });
}).listen(PORTA, () => console.log(`[ia-simulada] ouvindo na porta ${PORTA}`));
