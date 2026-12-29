// 외부 통신 없이 Responses API의 원본 JSON 형식으로 시험합니다.
export function message(value, reason = '') {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  const blocked = reason === 'refusal';
  const content = blocked ? [{ type: 'refusal', refusal: '제공할 수 없습니다.' }]
    : text ? [{ type: 'output_text', text }] : [];
  const incomplete = reason && !blocked;
  return {
    status: incomplete ? 'incomplete' : 'completed',
    ...(incomplete ? { incomplete_details: { reason } } : {}),
    output: [{ type: 'message', role: 'assistant', content }],
  };
}

export const ok = (value, reason) => Response.json(message(value, reason));
