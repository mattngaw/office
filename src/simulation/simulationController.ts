import type { OfficeState } from '../engine/officeState';
import type { AgentTool } from '../engine/types';
import {
  AGENT_NAMES, AGENT_TOOLS, TASK_DESCRIPTIONS,
  SIM_ACTIVITY_MIN, SIM_ACTIVITY_MAX,
  SIM_TOOL_CHANGE_MIN, SIM_TOOL_CHANGE_MAX,
  SIM_TASK_MIN, SIM_TASK_MAX,
  SIM_SPAWN_DELAY, SIM_INITIAL_AGENTS,
  SIM_MIN_AGENTS, SIM_MAX_AGENTS,
} from '../constants';

function randomRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

interface AgentSim {
  id: string;
  activityTimer: number;
  toolTimer: number;
  taskTimer: number;
}

export class SimulationController {
  private state: OfficeState;
  private agents: AgentSim[] = [];
  private spawnTimer = 0;
  private spawnCount = 0;
  private usedNames: Set<string> = new Set();
  private interval: ReturnType<typeof setInterval> | null = null;
  private manageTimer = 0;

  constructor(state: OfficeState) {
    this.state = state;
  }

  start(): void {
    // Stagger initial spawns
    this.spawnTimer = 0;
    this.spawnCount = 0;

    // Tick simulation at ~4Hz
    this.interval = setInterval(() => this.tick(0.25), 250);
  }

  stop(): void {
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }
  }

  private tick(dt: number): void {
    // Spawn initial agents
    if (this.spawnCount < SIM_INITIAL_AGENTS) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnAgent();
        this.spawnCount++;
        this.spawnTimer = SIM_SPAWN_DELAY;
      }
    }

    // Update each agent's timers
    for (const agent of this.agents) {
      const char = this.state.characters.get(agent.id);
      if (!char) continue;

      // Activity toggle
      agent.activityTimer -= dt;
      if (agent.activityTimer <= 0) {
        if (char.isActive) {
          // Maybe complete task
          if (Math.random() < 0.1) {
            this.state.showBubble(agent.id, 'complete');
          }
          this.state.setAgentActive(agent.id, false);
          agent.activityTimer = randomRange(SIM_ACTIVITY_MIN, SIM_ACTIVITY_MAX);
        } else {
          this.state.setAgentActive(agent.id, true);
          this.state.setAgentTask(agent.id, pick(TASK_DESCRIPTIONS));
          this.state.setAgentTool(agent.id, pick(AGENT_TOOLS) as AgentTool);
          agent.activityTimer = randomRange(SIM_TASK_MIN, SIM_TASK_MAX);
          agent.toolTimer = randomRange(SIM_TOOL_CHANGE_MIN, SIM_TOOL_CHANGE_MAX);
        }
      }

      // Tool cycling (only while active)
      if (char.isActive) {
        agent.toolTimer -= dt;
        if (agent.toolTimer <= 0) {
          const tool = pick(AGENT_TOOLS) as AgentTool;
          this.state.setAgentTool(agent.id, tool);
          agent.toolTimer = randomRange(SIM_TOOL_CHANGE_MIN, SIM_TOOL_CHANGE_MAX);

          // Random bubbles
          if (Math.random() < 0.05) {
            this.state.showBubble(agent.id, 'permission');
          } else if (Math.random() < 0.1) {
            this.state.showBubble(agent.id, 'waiting');
          }
        }
      }
    }

    // Manage agent count (spawn/despawn)
    this.manageTimer -= dt;
    if (this.manageTimer <= 0 && this.spawnCount >= SIM_INITIAL_AGENTS) {
      this.manageTimer = randomRange(15, 40);

      if (Math.random() < 0.03) {
        const count = this.agents.length;
        if (count < SIM_MAX_AGENTS && Math.random() < 0.5) {
          this.spawnAgent();
        } else if (count > SIM_MIN_AGENTS) {
          this.despawnAgent();
        }
      }
    }
  }

  private spawnAgent(): void {
    // Pick unused name
    let name = pick(AGENT_NAMES);
    let attempts = 0;
    while (this.usedNames.has(name) && attempts < 20) {
      name = pick(AGENT_NAMES);
      attempts++;
    }
    this.usedNames.add(name);

    const paletteIndex = this.agents.length % 6;
    const char = this.state.addAgent(name, paletteIndex);

    const agent: AgentSim = {
      id: char.id,
      activityTimer: randomRange(2, 5), // start active quickly
      toolTimer: randomRange(SIM_TOOL_CHANGE_MIN, SIM_TOOL_CHANGE_MAX),
      taskTimer: randomRange(SIM_TASK_MIN, SIM_TASK_MAX),
    };

    this.agents.push(agent);
  }

  private despawnAgent(): void {
    // Pick a random idle agent to despawn
    const idle = this.agents.filter(a => {
      const char = this.state.characters.get(a.id);
      return char && !char.isActive;
    });

    if (idle.length === 0) return;

    const agent = pick(idle);
    this.state.removeAgent(agent.id);
    this.agents = this.agents.filter(a => a.id !== agent.id);
    // Note: name stays in usedNames to prevent reuse
  }

  getAgentCount(): number {
    return this.agents.length;
  }
}
