**Versão:** v1.0  
**Data:** 2026-10-31  
**Autoridade:** CEO  
**Estado documental:** INTEGRAÇÃO DOCUMENTAL REGISTRADA  
**Estado técnico:** NÃO IMPLEMENTADO / NÃO HOMOLOGADO  
**Fonte normativa preservada:** GI-GOV-001 v1.0 — APROVADO

## 1. Objetivo e preservação

Este registro conecta a Matriz de Autoridade GI-GOV-001 aos artefatos de organograma, arquitetura, governança institucional, permissões e fluxos de aprovação do AIO Digital Office. GI-GOV-001 v1.0 permanece intacto como fonte normativa aprovada. Este documento é um adendo de integração, não uma revisão nem substituição da fonte.

Princípio obrigatório: **Gestão Inteligente administra. Controladoria IA controla. CEO aprova.**

## 2. Aplicação ao organograma

A Gestão Inteligente é um departamento do AIO Digital Office, organizado em três frentes funcionais:
- **Inteligência de Performance:** produtividade, entregas, qualidade, confiabilidade, metas, indicadores e valor operacional.
- **Controladoria IA:** orçamento, custos, despesas, comprovantes, recorrências, custo-benefício, pareceres e auditoria financeira.
- **Gestão de Infraestrutura:** ferramentas, serviços, integrações, disponibilidade, manutenção, saúde operacional e otimização técnica.

Relações de autoridade:
- CEO: autoridade executiva final e aprovador das matérias reservadas.
- Orquestrador Central: coordena e distribui execução autorizada; não aprova matérias reservadas nem cria autoridade paralela.
- Gestão Inteligente: administra dentro do escopo, orçamento, permissões e limites já aprovados.
- Controladoria IA: controla, verifica e emite parecer; parecer favorável não autoriza despesa.
- CTO/Engenharia: responsabilidade técnica dentro do mandato documentado; decisões reservadas e alterações críticas são escaladas ao CEO conforme a autoridade vigente.
- Jarvis: interface de assistência e encaminhamento; não aprova nem substitui o Orquestrador.
- Agentes especializados: só recebem identidade, owner, capacidade e permissões após registro verificável no registry.

A proposta de organograma reconstruído continua identificada como PROPOSTA NÃO RATIFICADA. Este adendo integra regras de autoridade sem ratificar relações de reporte ainda não confirmadas, sem inventar ocupantes e sem declarar instâncias ativas.

## 3. Matriz de autoridade integrada

| Atividade | Gestão Inteligente | Controladoria IA | CEO |
| --- | --- | --- | --- |
| Monitoramento operacional | Executa | Consulta quando necessário | Supervisiona |
| Indicadores de produtividade | Performance executa | Consulta impacto/custo | Supervisiona |
| Otimização dentro dos limites aprovados | Executa | Avalia impacto financeiro | Decide exceções estratégicas |
| Inventário e saúde da infraestrutura | Infraestrutura executa | Consulta custos | Supervisiona |
| Consolidação de custos | Fornece dados | Executa e controla | Supervisiona |
| Orçamento e comprovantes | Fornece evidências | Verifica e emite parecer | Decide exceções |
| Custo-benefício | Fornece métricas | Emite parecer | Decide quando reservado |
| Recomendação de investimento | Recomenda | Emite parecer financeiro | Decide |
| Investimento estratégico | Não aprova | Não aprova | Aprova |
| Aumento de orçamento/alçada | Não aprova | Analisa e recomenda | Aprova |
| Ferramenta já autorizada | Opera dentro do escopo | Controla impacto | Define limites |
| Política financeira | Não altera | Propõe/analisa | Aprova |
| Permissão crítica | Não altera autonomamente | Avalia impacto | Aprova |
| Auditoria | Fornece evidências | Controla/valida conforme independência | Decide exceções |

## 4. Regras institucionais de permissão

1. Menor privilégio, necessidade de conhecimento, segregação de funções e deny-by-default.
2. Nenhuma recomendação, parecer, aprovação documental ou silêncio equivale a autorização.
3. Nenhum agente pode elevar a própria permissão, alterar a própria alçada, aprovar a própria solicitação ou contornar um gate.
4. Permissões são individualizadas por agente/instância, recurso, dado e ação: leitura, criação, edição, exclusão, exportação, execução e administração.
5. Credenciais, segredos e dados pessoais permanecem estritamente restritos.
6. Acesso a custos/orçamento/comprovantes é primariamente da Controladoria IA; produtividade/entregas da Inteligência de Performance; ferramentas/integrações da Gestão de Infraestrutura; logs técnicos conforme função técnica e necessidade.
7. Toda concessão, alteração, exceção, expiração e revogação exige identidade, justificativa, escopo, aprovador aplicável, prazo, evidência e registro.
8. A matriz detalhada por agente e o enforcement técnico permanecem pendentes; esta integração documental não concede nem modifica permissões reais.

## 5. Fluxo obrigatório de aprovação

**Solicitação → avaliação operacional → parecer da Controladoria IA (quando houver impacto financeiro) → decisão do CEO quando reservada → execução no escopo autorizado → teste/readback → registro de evidências.**

Toda solicitação deve registrar: ID; solicitante; objetivo; justificativa; projeto/departamento; recurso/dados afetados; ação pretendida; impacto operacional e financeiro; orçamento/alçada aplicável; risco; evidências; parecer; aprovador; decisão; escopo/limite/prazo; executor; teste; readback; estado final.

A autorização deve anteceder o compromisso financeiro ou efeito externo. Solicitações incompletas, sem permissão, sem evidência ou fora do escopo permanecem BLOQUEADAS e são escaladas. O solicitante não aprova a própria solicitação. O executor não é o único validador quando independência for necessária.

## 6. Matérias reservadas ao CEO

- Aumentos significativos de custos, novos investimentos estratégicos e aumentos de orçamento.
- Contratação de ferramentas/serviços com impacto relevante e compromissos contratuais.
- Alterações da política financeira ou da estrutura organizacional.
- Alterações críticas de permissões e exceções de governança.
- Uso de recursos/dados fora das permissões aprovadas, quando admissível.
- Decisões estratégicas, de risco relevante, privacidade ou produção já reservadas pela governança institucional.

Os limites monetários, percentuais e alçadas departamentais ainda não foram parametrizados. Até aprovação expressa dos valores, não presumir limites nem autonomia financeira adicional; escalar compromissos potencialmente significativos. É proibido fracionar despesas para contornar alçadas.

## 7. Integração com arquitetura e Command Center

- **Organograma:** apresentar a Gestão Inteligente com três frentes e separar autoridade executiva, coordenação operacional, controle financeiro e execução técnica.
- **Orquestrador:** validar autorização e escopo antes de distribuir/acionar execução; registrar bloqueio e escalonamento.
- **CEO Command Center:** distinguir solicitações, pareceres, aprovações pendentes, decisões, execução, testes, readbacks e evidências; não exibir recomendação como aprovação.
- **Hub / Policy Engine:** a especificação deverá representar permissões por agente/recurso/ação, gates, deny-by-default, auditoria e revogação. Nenhuma configuração de runtime é afirmada neste registro.
- **Política financeira e auditoria:** manter GI-FIN-001 e GI-AUD-001 como referências relacionadas, sem inventar limites ou fechar auditorias sem evidência.

## 8. Lacunas e dependências

- Organograma literal aprovado e relações formais de reporte ainda não recuperados/ratificados.
- Responsáveis funcionais e agentes nomeados dependem de inventário real do registry.
- Limites monetários, percentuais e alçadas por departamento aguardam proposta fundamentada e aprovação do CEO.
- Matriz detalhada de acesso e autonomia por instância ainda não concluídas.
- Pesos/fórmulas de custo-benefício, metas/faixas e cadência de relatórios/auditorias pendentes.
- Contratos de integração e enforcement no Hub/Policy Engine não comprovados.
- Integração do painel e testes de autorização ainda não executados.

## 9. Critérios de conclusão

**Documental:** fontes identificadas; GI-GOV-001 preservado; regras incorporadas por referência ao organograma/arquitetura/Command Center; alterações versionadas e lidas de volta nos repositórios.

**Técnico:** matriz por agente/recurso/ação configurada no ambiente identificado; gates aplicados; testes positivos e negativos executados; logs e evidências preservados; readback independente; homologação e aprovação operacional registradas. Até satisfazer esses critérios, estado técnico = NÃO IMPLEMENTADO / NÃO HOMOLOGADO.

## 10. Registro de alteração

ID: AIO-DO-GOV-INTEGRATION-001  
Tipo: integração documental e alinhamento institucional  
Fonte preservada: GI-GOV-001 v1.0  
Escopo: organograma, arquitetura, governança, permissões e fluxo de aprovação  
Sem autorização implícita para gastos, contratos, provisionamento, concessão de acesso, alteração de produção ou publicação externa.