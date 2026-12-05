import React, { useEffect, useState } from 'react';
import { Activity, ArrowRight, Award, ClipboardCheck, Database, FlaskConical, Hourglass, Lightbulb, LockKeyhole, Network, Scale, Sparkles } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useForum } from '../context/ForumContext';
import { auth } from '../firebase';
import AuthModal from '../components/AuthModal';
import PageGuide from '../components/PageGuide';
import ProjectRequestModal from '../components/ProjectRequestModal';
import usePageMeta from '../hooks/usePageMeta';
import { PAGE_META } from '../data/pageMeta';
import './Playground.css';
import { toolIsNew } from '../data/playgroundTools';

export default function Playground() {
  usePageMeta(PAGE_META.playground.title, PAGE_META.playground.description, { canonicalPath: PAGE_META.playground.path });
  const { user, authLoading } = useForum();
  const navigate = useNavigate();
  const [showAuth, setShowAuth] = useState(false);
  const [openSignalsAfterAuth, setOpenSignalsAfterAuth] = useState(false);
  const [pendingRequestTool, setPendingRequestTool] = useState(null);
  const [requestTool, setRequestTool] = useState(null);

  useEffect(() => {
    if (openSignalsAfterAuth && user) {
      navigate('/health');
    }
  }, [openSignalsAfterAuth, user, navigate]);

  useEffect(() => {
    if (pendingRequestTool && user) {
      setRequestTool(pendingRequestTool);
      setPendingRequestTool(null);
    }
  }, [pendingRequestTool, user]);

  const openPersonalSignals = () => {
    if (user) {
      navigate('/health');
      return;
    }
    setOpenSignalsAfterAuth(true);
    setShowAuth(true);
  };
  const accessStatus = requiresSignIn => requiresSignIn ? (user ? 'Ready to use' : <><LockKeyhole size={14} /> Sign-in required</>) : 'No sign-in required';
  const openProjectRequest = tool => {
    if (user) setRequestTool(tool);
    else { setPendingRequestTool(tool); setShowAuth(true); }
  };
  const projectAction = tool => <button className="playground-shape" onClick={() => openProjectRequest(tool)}><Lightbulb size={14} /> Help shape</button>;

  return (
    <main className="playground-page">
      <section className="playground-hero">
        <span className="playground-eyebrow"><FlaskConical size={15} /> CAIO Leadership Lab</span>
        <h1>AI Playground</h1>
        <p>A home for practical AI experiments: tools worth testing, projects worth sharing, and ideas that turn into better decisions.</p>
      </section>

      <section className="playground-grid" aria-label="AI Playground apps">
        <article className="playground-card decision-card">
          <div className="playground-icon decision"><Scale size={22} /></div>
          <div className="playground-card-copy">
            <div className="playground-label">Decision support</div>
            <h2>Build vs. Buy Decision Studio</h2>
            <p>Use a transparent nine-factor rubric to decide whether an AI initiative should be built, bought, or delivered as a hybrid solution.</p>
          </div>
          <div className="playground-card-footer">
            <span>{accessStatus(false)}</span>
            <div className="playground-card-actions"><button onClick={() => navigate('/playground/build-vs-buy')}>Evaluate a use case <ArrowRight size={16} /></button><button className="playground-discuss" onClick={() => navigate('/playground/community?tool=build-buy')}>Discuss</button>{projectAction('build-buy')}</div>
          </div>
        </article>

        <article className="playground-card vendor-card">
          <div className="playground-icon vendors"><Network size={22} /></div>
          <div className="playground-card-copy">
            <div className="playground-label">Private workspace</div>
            <h2>Vendor Portfolio Mapper</h2>
            <p>Add the tools your company uses, confirm AI-generated capability profiles, and identify overlap hypotheses before a renewal conversation.</p>
          </div>
          <div className="playground-card-footer">
            <span>{accessStatus(true)}</span>
            <div className="playground-card-actions"><button onClick={() => navigate('/playground/vendor-portfolio')} disabled={authLoading}>{user ? 'Map portfolio' : 'Sign in to start'} <ArrowRight size={16} /></button><button className="playground-discuss" onClick={() => navigate('/playground/community?tool=vendors')}>Discuss</button>{projectAction('vendors')}</div>
          </div>
        </article>

        <article className="playground-card certifications-card">
          <div className="playground-icon certifications"><Award size={22} /></div>
          <div className="playground-card-copy">
            <div className="playground-label">Career intelligence</div>
            <h2>Certification Navigator</h2>
            <p>Explore verified certifications across technology, finance, insurance, teaching, quality, and more—organized by level, requirements, cost, and authority.</p>
          </div>
          <div className="playground-card-footer">
            <span>{accessStatus(false)}</span>
            <div className="playground-card-actions"><button onClick={() => navigate('/certifications')}>Explore catalog <ArrowRight size={16} /></button><button className="playground-discuss" onClick={() => navigate('/playground/community?tool=certifications')}>Discuss</button>{projectAction('certifications')}</div>
          </div>
        </article>

        <article className="playground-card compass-card">
          <div className="playground-icon compass"><ClipboardCheck size={22} /></div>
          <div className="playground-card-copy">
            <div className="playground-label">Private assessment</div>
            <h2>CAIO Compass</h2>
            <p>Assess AI maturity across vision, strategy, metrics, governance, people, processes, and technology—then get a focused 90-day starting point.</p>
          </div>
          <div className="playground-card-footer">
            <span>{accessStatus(true)}</span>
            <div className="playground-card-actions"><button onClick={() => navigate('/playground/caio-compass')} disabled={authLoading}>{user ? 'Start assessment' : 'Sign in to start'} <ArrowRight size={16} /></button><button className="playground-discuss" onClick={() => navigate('/playground/community?tool=compass')}>Discuss</button>{projectAction('compass')}</div>
          </div>
        </article>

        <article className="playground-card featured">
          <div className="playground-icon signals"><Activity size={22} /></div>
          <div className="playground-card-copy">
            <div className="playground-label">Private app</div>
            <h2>Fitbit Health Analytics</h2>
            <p>Connect your Fitbit securely to explore personal sleep, recovery, activity, and heart-rate signals. Your data stays private to you.</p>
          </div>
          <div className="playground-card-footer">
            <span>{accessStatus(true)}</span>
            <div className="playground-card-actions"><button onClick={openPersonalSignals} disabled={authLoading}>{user ? 'Open Personal Signals' : 'Sign in to access'} <ArrowRight size={16} /></button><button className="playground-discuss" onClick={() => navigate('/playground/community?tool=health')}>Discuss</button>{projectAction('health')}</div>
          </div>
        </article>

        <article className="playground-card data-card">
          <div className="playground-icon data"><Database size={22} /></div>
          <div className="playground-card-copy">
            <div className="playground-label">{toolIsNew('data-atlas') ? 'New dataset · Open data' : 'Open data'}</div>
            <h2>Data Atlas</h2>
            <p>Explore public datasets through interactive maps and charts, with every figure traceable to its source. New datasets are added over time.</p>
          </div>
          <div className="playground-card-footer">
            <span>{accessStatus(false)}</span>
            <div className="playground-card-actions"><button onClick={() => navigate('/playground/data-atlas')}>Explore datasets <ArrowRight size={16} /></button><button className="playground-discuss" onClick={() => navigate('/playground/community?tool=data-atlas')}>Discuss</button>{projectAction('data-atlas')}</div>
          </div>
        </article>

        <article className="playground-card capsule-card-entry">
          <div className="playground-icon capsule"><Hourglass size={22} /></div>
          <div className="playground-card-copy">
            <div className="playground-label">{toolIsNew('time-capsule') ? 'New · Community forecast' : 'Community forecast'}</div>
            <h2>AI Time Capsule</h2>
            <p>Put your AI predictions on the record. Pick a year from 2027 to 2040 and claim a pixel on its canvas; when that year ends, AI reviews who saw it coming and members weigh in.</p>
          </div>
          <div className="playground-card-footer">
            <span>Free to browse · sign in to predict</span>
            <div className="playground-card-actions"><button onClick={() => navigate('/playground/time-capsule')}>Make your call <ArrowRight size={16} /></button><button className="playground-discuss" onClick={() => navigate('/playground/community?tool=time-capsule')}>Discuss</button>{projectAction('time-capsule')}</div>
          </div>
        </article>

        <article className="playground-card community-card">
          <div className="playground-icon projects"><Sparkles size={22} /></div>
          <div className="playground-card-copy">
            <div className="playground-label">Community workspace</div>
            <h2>Playground Community</h2>
            <p>Suggest new tools, ask questions, and share practical learnings from every AI Playground experiment.</p>
          </div>
          <div className="playground-card-footer">
            <span>{accessStatus(false)}</span>
            <button onClick={() => navigate('/playground/community')}>
              Join the discussion <ArrowRight size={16} />
            </button>
          </div>
        </article>
      </section>

      <section className="playground-note">
        <h2>How the Playground works</h2>
        <p>Apps can be public, shared with the community, or private to your account. Each app makes its data boundary clear before you start.</p>
      </section>

      {requestTool && <ProjectRequestModal tool={requestTool} onClose={() => setRequestTool(null)} />}
      {showAuth && <AuthModal onClose={() => { setShowAuth(false); setOpenSignalsAfterAuth(false); if (!auth.currentUser) setPendingRequestTool(null); }} />}
      <PageGuide id="playground" />
    </main>
  );
}
