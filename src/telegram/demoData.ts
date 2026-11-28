import type { TelegramThread } from '../types/telepilot';

export function createInitialDemoThreads(): TelegramThread[] {
  return [
    {
      id: 'tg-deal-elena',
      chatId: 84219031,
      chatTitle: 'Elena Vance · TVM Ventures',
      chatType: 'private',
      senderName: 'Elena Vance',
      senderHandle: '@elena_tvm',
      priority: 'P1',
      category: 'DEAL',
      unreadCount: 2,
      receivedAt: 'Just now',
      summary: 'Seed tranche $450,000 sign-off before 15:00 UTC partner sync',
      status: 'pending',
      messages: [
        {
          id: 'm-101',
          telegramMessageId: 4091,
          sender: 'Elena Vance',
          direction: 'inbound',
          text: 'Quick sign-off before partner sync: can we lock the $450,000 seed tranche and wire instructions ending 8842 by 15:00 UTC?',
          timestamp: '14:42',
          via: 'telegram',
        },
      ],
      actions: [
        {
          id: 'act-deal-1',
          label: 'Confirm — signing memo now',
          replyText: 'Confirmed — locking the tranche and sending the signed memo within 10 minutes.',
          kind: 'quick_reply',
        },
        {
          id: 'act-deal-2',
          label: 'Need 30m — sync at 15:30',
          replyText: 'Stepping out right now — give me 30m and let us finalize at 15:30 UTC.',
          kind: 'quick_reply',
        },
        {
          id: 'act-deal-voice',
          label: 'Voice Reply (G2 Mic)',
          replyText: '',
          kind: 'voice_reply',
        },
        {
          id: 'act-deal-snooze',
          label: 'Snooze -> Next Priority',
          replyText: '',
          kind: 'snooze',
        },
      ],
    },
    {
      id: 'tg-incident-sre',
      chatId: -10021904412,
      chatTitle: '#prod-alerts · On-Call SRE',
      chatType: 'group',
      senderName: 'On-Call SRE Bot',
      senderHandle: '@sre_pager_bot',
      priority: 'P1',
      category: 'INCIDENT',
      unreadCount: 4,
      receivedAt: '2m ago',
      summary: 'eu-west-2 API p99 latency 1,840ms after v2.14.3 deploy',
      status: 'pending',
      messages: [
        {
          id: 'm-201',
          telegramMessageId: 7812,
          sender: 'On-Call SRE Bot',
          direction: 'inbound',
          text: 'ALERT: eu-west-2 API p99 latency spiked to 1,840ms after release v2.14.3. Rollback token rbk_9941x ready. Approve auto-rollback to v2.14.2?',
          timestamp: '14:40',
          via: 'telegram',
        },
      ],
      actions: [
        {
          id: 'act-sre-1',
          label: 'Approve rollback v2.14.2',
          replyText: 'Approved: execute automated rollback to v2.14.2 on eu-west-2 and notify when p99 drops below 250ms.',
          kind: 'quick_reply',
        },
        {
          id: 'act-sre-2',
          label: 'Hold — checking Grafana',
          replyText: 'Hold rollback for 5 minutes — inspecting eu-west-2 traces now.',
          kind: 'quick_reply',
        },
        {
          id: 'act-sre-voice',
          label: 'Voice Reply (G2 Mic)',
          replyText: '',
          kind: 'voice_reply',
        },
        {
          id: 'act-sre-snooze',
          label: 'Snooze -> Next Priority',
          replyText: '',
          kind: 'snooze',
        },
      ],
    },
    {
      id: 'tg-contract-marcus',
      chatId: 55108924,
      chatTitle: 'Marcus Lin · General Counsel',
      chatType: 'private',
      senderName: 'Marcus Lin',
      senderHandle: '@marcus_legal',
      priority: 'P2',
      category: 'CONTRACT',
      unreadCount: 1,
      receivedAt: '6m ago',
      summary: 'Acme Robotics MSA ($128,500 ARR) DocuSign greenlight',
      status: 'pending',
      messages: [
        {
          id: 'm-301',
          telegramMessageId: 5230,
          sender: 'Marcus Lin',
          direction: 'inbound',
          text: 'Updated MSA redlines ready for Acme Robotics ($128,500 ARR). Only liability cap changed to 2x annual fees. OK to dispatch DocuSign?',
          timestamp: '14:36',
          via: 'telegram',
        },
      ],
      actions: [
        {
          id: 'act-con-1',
          label: 'Approved — send DocuSign',
          replyText: '2x cap works for me — please send the DocuSign envelope to Acme Robotics today.',
          kind: 'quick_reply',
        },
        {
          id: 'act-con-2',
          label: 'Reviewing cap after walk',
          replyText: 'On the move right now — I will review Section 9 in 20 minutes and confirm.',
          kind: 'quick_reply',
        },
        {
          id: 'act-con-voice',
          label: 'Voice Reply (G2 Mic)',
          replyText: '',
          kind: 'voice_reply',
        },
        {
          id: 'act-con-snooze',
          label: 'Snooze -> Next Priority',
          replyText: '',
          kind: 'snooze',
        },
      ],
    },
    {
      id: 'tg-review-priya',
      chatId: -10099123456,
      chatTitle: 'Core Firmware · Engineering',
      chatType: 'group',
      senderName: 'Priya Nair',
      senderHandle: '@priya_eng',
      priority: 'P2',
      category: 'REVIEW',
      unreadCount: 3,
      receivedAt: '11m ago',
      summary: 'PR #418 Even G2 pretext chunker passed CI, ready to merge',
      status: 'pending',
      messages: [
        {
          id: 'm-401',
          telegramMessageId: 6344,
          sender: 'Priya Nair',
          direction: 'inbound',
          text: 'PR #418 (Even G2 576x288 pretext chunker) passed CI with 0 regressions across 48 test cases. Ready for merge before release cut?',
          timestamp: '14:31',
          via: 'telegram',
        },
      ],
      actions: [
        {
          id: 'act-rev-1',
          label: 'LGTM — merge to main',
          replyText: 'LGTM — merge PR #418 to main and tag the G2 release candidate.',
          kind: 'quick_reply',
        },
        {
          id: 'act-rev-2',
          label: 'Hold until 17:00 cut',
          replyText: 'Looks solid — hold merge until we finish the 17:00 simulator smoke check.',
          kind: 'quick_reply',
        },
        {
          id: 'act-rev-voice',
          label: 'Voice Reply (G2 Mic)',
          replyText: '',
          kind: 'voice_reply',
        },
        {
          id: 'act-rev-snooze',
          label: 'Snooze -> Next Priority',
          replyText: '',
          kind: 'snooze',
        },
      ],
    },
    {
      id: 'tg-monitor-defi',
      chatId: 90910022,
      chatTitle: 'DeFi Sentinel · Read-Only Bot',
      chatType: 'bot',
      senderName: 'DeFi Sentinel',
      senderHandle: '@defi_sentinel_bot',
      priority: 'P3',
      category: 'MONITOR',
      unreadCount: 1,
      receivedAt: '18m ago',
      summary: 'Paper monitor alert: ETH/USDC TVL +8.4% ($14.2M), gas 6.2 gwei',
      readOnly: true,
      status: 'pending',
      messages: [
        {
          id: 'm-501',
          telegramMessageId: 9108,
          sender: 'DeFi Sentinel',
          direction: 'inbound',
          text: 'READ-ONLY MONITOR: ETH/USDC pool TVL shifted +8.4% ($14.2M) and mainnet gas dropped to 6.2 gwei. Paper alert only — zero custody actions enabled.',
          timestamp: '14:24',
          via: 'telegram',
        },
      ],
      actions: [
        {
          id: 'act-mon-1',
          label: 'Acknowledge (Read-Only)',
          replyText: '/ack Telemetry noted — keep passive monitoring active.',
          kind: 'ack_readonly',
        },
        {
          id: 'act-mon-2',
          label: 'Mute Bot 4 Hours',
          replyText: '/mute 4h',
          kind: 'ack_readonly',
        },
        {
          id: 'act-mon-voice',
          label: 'Voice Note (G2 Mic)',
          replyText: '',
          kind: 'voice_reply',
        },
        {
          id: 'act-mon-snooze',
          label: 'Snooze -> Next Priority',
          replyText: '',
          kind: 'snooze',
        },
      ],
    },
  ];
}

let injectedSeq = 1;

export function createInjectedUrgentThread(): TelegramThread {
  const seq = injectedSeq++;
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const msgId = 9500 + seq;

  const templates = [
    {
      senderName: 'Samir Patel',
      senderHandle: '@samir_founder',
      chatTitle: 'Samir Patel · Co-Founder',
      category: 'DEAL' as const,
      text: 'Demo stage starts in 8 mins! Confirming our $120,000 pilot quote & verification code 449182 for the enterprise buyer?',
      reply1: 'Confirmed — greenlight the pilot quote, walking to the stage now.',
      reply2: 'Hold quote 5 mins — joining you backstage.',
    },
    {
      senderName: 'Cloud Watchdog',
      senderHandle: '@infra_watch_bot',
      chatTitle: '#edge-ops · Live Incident',
      category: 'INCIDENT' as const,
      text: 'P1 ALERT: Webhook relay TLS cert rotates in 14m (key tok_edge92k). Confirm zero-downtime failover to eu-central-1?',
      reply1: 'Confirmed: trigger zero-downtime failover to eu-central-1 now.',
      reply2: 'Pause rotation — checking health metrics.',
    },
  ];

  const tpl = templates[(seq - 1) % templates.length];

  return {
    id: `tg-urgent-${Date.now()}-${seq}`,
    chatId: 77410000 + seq,
    chatTitle: tpl.chatTitle,
    chatType: 'private',
    senderName: tpl.senderName,
    senderHandle: tpl.senderHandle,
    priority: 'P1',
    category: tpl.category,
    unreadCount: 1,
    receivedAt: 'Just now',
    summary: tpl.text.slice(0, 72),
    status: 'pending',
    messages: [
      {
        id: `m-inj-${seq}`,
        telegramMessageId: msgId,
        sender: tpl.senderName,
        direction: 'inbound',
        text: tpl.text,
        timestamp: `${hh}:${mm}`,
        via: 'telegram',
      },
    ],
    actions: [
      {
        id: `act-inj-1-${seq}`,
        label: 'Approve & Reply Now',
        replyText: tpl.reply1,
        kind: 'quick_reply',
      },
      {
        id: `act-inj-2-${seq}`,
        label: 'Hold 5 Minutes',
        replyText: tpl.reply2,
        kind: 'quick_reply',
      },
      {
        id: `act-inj-voice-${seq}`,
        label: 'Voice Reply (G2 Mic)',
        replyText: '',
        kind: 'voice_reply',
      },
      {
        id: `act-inj-snooze-${seq}`,
        label: 'Snooze -> Next Priority',
        replyText: '',
        kind: 'snooze',
      },
    ],
  };
}
