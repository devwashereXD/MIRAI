import React from 'react';
import { motion } from 'motion/react';
import {
  Radio,
  CalendarCheck,
  ShieldCheck,
  Globe,
  MessageSquare,
  ArrowUpRight,
} from 'lucide-react';
import SpotlightCard from './reactbits/SpotlightCard';
import BlurText from './reactbits/BlurText/BlurText';
import ShinyText from './reactbits/ShinyText';
import OrbPersonaController from './OrbPersonaController';
import { AuroraText } from './MotionPrimitives';
import { getPersona } from '../services/miraiPersonas';

export default function MiraiHomeScreen({
  userName,
  activeTheme,
  persona,
  onChangePersona,
  renderOrb,
  orbSize,
  isGenerating,
  recentChats = [],
  skillsCount = 0,
  onStartPrompt,
  onOpenChat,
  onOpenMiraiVoice,
}) {
  const personaCfg = getPersona(persona);
  const spotlightTint =
    activeTheme?.aurora?.[2] || 'rgba(255, 106, 43, 0.35)';

  const cards = [
    {
      id: 'converse',
      icon: Radio,
      title: 'MIRAI Live Voice',
      desc: 'Full-screen real-time conversation with adaptive voice and orb.',
      action: onOpenMiraiVoice,
      tag: 'Voice Mode',
    },
    {
      id: 'plan',
      icon: CalendarCheck,
      title: 'Smart Day Planner',
      desc: 'Build a focused execution schedule adapted to your current persona.',
      action: () => onStartPrompt('Help me plan my day'),
      tag: personaCfg.label,
    },
    {
      id: 'audit',
      icon: ShieldCheck,
      title: 'Code & Security Audit',
      desc: `Scan workspace files and bugs across ${skillsCount || '60+'} loaded skills.`,
      action: () => onStartPrompt('Run a security and bug hunter audit on my workspace'),
      tag: 'Codex + REA',
    },
    {
      id: 'research',
      icon: Globe,
      title: 'Live Web & Weather',
      desc: 'Pull real-time headlines, tech discussions, or live city forecasts.',
      action: () => onStartPrompt("What's happening in AI news today?"),
      tag: 'Real-Time',
    },
  ];

  return (
    <section className="home-screen-stage" aria-label="MIRAI Home Screen">
      <motion.div
        className="home-hero-center"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
      >
        <OrbPersonaController
          persona={persona}
          onChangePersona={onChangePersona}
          size={orbSize}
          isGenerating={isGenerating}
        >
          {renderOrb(orbSize)}
        </OrbPersonaController>

        <div className="greeting-block home-greeting">
          <div className="greeting-user-badge">
            <span className="greeting-dot" aria-hidden="true" />
            <span className="greeting-prefix">Hello,</span>
            <AuroraText
              colors={activeTheme.aurora}
              duration={7000}
              className="greeting-user-name"
            >
              {userName}
            </AuroraText>
            {skillsCount > 0 && (
              <ShinyText
                text={`· ${skillsCount} Skills Ready`}
                color="rgba(255,255,255,0.58)"
                shineColor="#ffffff"
                speed={3.2}
                className="home-skills-shiny"
              />
            )}
          </div>

          <h1 className="greeting-main">
            <BlurText
              text={`Welcome home, ${userName}. What should Mirai craft next?`}
              animateBy="words"
              delay={45}
              duration={0.42}
              direction="bottom"
              className="home-blur-headline"
            />
          </h1>
        </div>
      </motion.div>

      <div className="home-bento-grid">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <SpotlightCard
              key={card.id}
              className="mirai-spotlight-tile"
              spotlightColor={spotlightTint}
              intensity={0.22}
              spotlightSize={220}
              borderGlow={0.75}
              onClick={card.action}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  card.action();
                }
              }}
            >
              <div className="tile-top-row">
                <span className="tile-icon-wrap">
                  <Icon size={16} />
                </span>
                <span className="tile-tag">{card.tag}</span>
              </div>
              <h2 className="tile-title">{card.title}</h2>
              <p className="tile-desc">{card.desc}</p>
            </SpotlightCard>
          );
        })}
      </div>

      {recentChats.length > 0 && (
        <div className="home-recent-row">
          <span className="home-recent-label">Resume Conversation</span>
          <div className="home-recent-chips">
            {recentChats.slice(0, 3).map((chat) => (
              <button
                key={chat.id}
                type="button"
                className="home-recent-chip"
                onClick={() => onOpenChat(chat.id)}
              >
                <MessageSquare size={12} />
                <span>{chat.title}</span>
                <ArrowUpRight size={12} />
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
