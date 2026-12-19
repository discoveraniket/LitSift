# Agent System

> Design outline for the LitSift agent runtime.

## Agent responsibilities

- Interpret research requests.
- Select and call domain tools.
- Read and transform workspace information.
- Coordinate extraction workflows.
- Report progress and results to the UI.

## Request lifecycle

1. Resolve the model target.
2. Select a pipeline strategy.
3. Build the context budget.
4. Compact history.
5. Assemble the current turn.
6. Expose the strategy’s tools.
7. Run iterative inference/tool execution.
8. Stream events to the UI.
9. Finish, block, abort, or stop at the iteration limit.

## Tool registry

- Tool definition contract.
- Tool execution contract.
- Tool suites.
- Tool discovery.
- Result normalization.
- Error handling.
- Sideband performance metrics.

## Tool domains

- Workspace tools.
- Paper tools.
- Grid tools.
- UI tools.
- Meta-tools.

## Pipeline strategies

### Frontier dense strategy

- Larger-context model assumptions.
- Broad domain tool exposure.
- Frontier-oriented system prompt.

### Local iterative strategy

- Smaller-context model assumptions.
- Iterative tool use.
- Optional dynamic tool-suite loading.

## Context management

- Safe token budgets.
- History compaction.
- Working-loop pruning.
- Ambient workspace context.
- Attachments.
- Source excerpts.

## Events and observability

- Thinking events.
- Message chunks.
- Tool calls.
- Tool results.
- Follow-up suggestions.
- Completion and error events.
- Performance metrics.

## Safety and control

- Abort signals.
- Iteration limits.
- Visible tool execution.
- Human-editable results.
- Explicit provider configuration.

## TODO

- Add sequence diagram.
- Document tool authorization boundaries.
- Document retry policy and provider rate-limit behavior.
