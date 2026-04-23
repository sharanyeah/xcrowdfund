
import React, { useMemo, useState, useEffect } from 'react';
import { User, Project, UserRole, ProjectStatus } from '../types';
import {
  Shield, Briefcase, CheckCircle2, Clock, Award, ArrowLeft,
  Github, Globe, Mail, TrendingUp, XCircle, MapPin, Calendar,
  Zap, Star, Users, DollarSign, Activity, ChevronRight,
  ExternalLink, Link as LinkIcon, Twitter, Instagram, BookOpen,
  Target, BarChart3, Layers, Heart
} from 'lucide-react';

interface UserProfileProps {
  userId: string;
  projects: Project[];
  currentUser: User | null;
  onBack: () => void;
  onSelectProject: (projectId: string) => void;
}

const API_BASE = '';

const LINK_ICONS: Record<string, React.ReactNode> = {
  github: <Github className="w-4 h-4" />,
  twitter: <Twitter className="w-4 h-4" />,
  'twitter/x': <Twitter className="w-4 h-4" />,
  linkedin: <Globe className="w-4 h-4" />,
  portfolio: <Globe className="w-4 h-4" />,
  instagram: <Instagram className="w-4 h-4" />,
  kaggle: <BarChart3 className="w-4 h-4" />,
  researchgate: <BookOpen className="w-4 h-4" />,
  soundcloud: <Zap className="w-4 h-4" />,
};

function linkIcon(label: string) {
  return LINK_ICONS[label.toLowerCase()] ?? <LinkIcon className="w-4 h-4" />;
}

function formatDate(iso?: string) {
  if (!iso) return 'Unknown';
  return new Date(iso).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}

function formatCurrency(n: number) {
  if (n >= 100000) return `₹${(n / 100000).toFixed(1)}L`;
  if (n >= 1000) return `₹${(n / 1000).toFixed(1)}k`;
  return `₹${n}`;
}

const STATUS_STYLES: Record<string, string> = {
  COMPLETED: 'bg-emerald-50 text-emerald-700 border border-emerald-100',
  ACTIVE: 'bg-indigo-50 text-indigo-700 border border-indigo-100',
  STALLED: 'bg-amber-50 text-amber-700 border border-amber-100',
  FAILED: 'bg-red-50 text-red-700 border border-red-100',
  REVIEW: 'bg-slate-50 text-slate-600 border border-slate-100',
};

const ROLE_LABELS: Record<string, string> = {
  CREATOR: 'Project Creator',
  SKILL_CONTRIBUTOR: 'Skill Contributor',
  CONTRIBUTOR: 'Contributor',
  ADMIN: 'Admin',
};

function StatCard({ label, value, sub, icon }: { label: string; value: string | number; sub?: string; icon: React.ReactNode }) {
  return (
    <div className="bg-white border border-slate-100 rounded-3xl p-6 flex flex-col gap-3 shadow-sm">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-black text-slate-400 uppercase tracking-[0.25em]">{label}</span>
        <span className="text-slate-300">{icon}</span>
      </div>
      <p className="text-4xl font-black text-slate-900 tracking-tighter">{value}</p>
      {sub && <p className="text-xs text-slate-400 font-medium">{sub}</p>}
    </div>
  );
}

function SkillTag({ label }: { label: string }) {
  return (
    <span className="px-3 py-1.5 bg-slate-50 border border-slate-100 text-slate-600 text-[11px] font-bold rounded-xl tracking-wide hover:bg-indigo-50 hover:border-indigo-100 hover:text-indigo-600 transition-colors">
      {label}
    </span>
  );
}

const UserProfile: React.FC<UserProfileProps> = ({ userId, projects, currentUser, onBack, onSelectProject }) => {
  const [fetchedUser, setFetchedUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (currentUser && currentUser.id === userId) {
      setFetchedUser(null);
      return;
    }
    setLoading(true);
    fetch(`${API_BASE}/api/user/by-id/${userId}`)
      .then(r => r.ok ? r.json() : null)
      .then(data => { setFetchedUser(data); setLoading(false); })
      .catch(() => setLoading(false));
  }, [userId, currentUser]);

  const user: User | null = useMemo(() => {
    if (currentUser && currentUser.id === userId) return currentUser;
    if (fetchedUser) return fetchedUser;
    // Fallback: derive minimal user from project data
    const proj = projects.find(p => p.creatorId === userId);
    if (proj) {
      return {
        id: proj.creatorId, name: proj.creatorName, role: [UserRole.CREATOR],
        verificationStatus: 'REGISTERED' as any, reputation: proj.reputationScore,
        email: proj.contactEmail || '', socialLinks: [],
        avatar: `https://api.dicebear.com/7.x/avataaars/svg?seed=${proj.creatorId}`,
      } as User;
    }
    return null;
  }, [userId, currentUser, fetchedUser, projects]);

  const createdProjects = useMemo(() => projects.filter(p => p.creatorId === userId), [projects, userId]);

  const activeContributions = useMemo(() => {
    const list: { project: Project; skill: string; commitment: string }[] = [];
    projects.forEach(p => {
      const sc = p.skillContributors.find(s => s.userId === userId && s.status === 'APPROVED');
      if (sc) list.push({ project: p, skill: sc.specificSkill, commitment: sc.commitment });
    });
    return list;
  }, [projects, userId]);

  const completedContributions = useMemo(() => {
    const list: { project: Project; skill: string; note?: string; status: string }[] = [];
    projects.forEach(p => {
      const sc = p.skillContributors.find(s => s.userId === userId && (s.status === 'COMPLETED' || s.status === 'ENDED_EARLY'));
      if (sc) list.push({ project: p, skill: sc.specificSkill, note: sc.completionNote, status: sc.status });
    });
    return list;
  }, [projects, userId]);

  const recentActivity = useMemo(() => {
    const logs: { action: string; details: string; timestamp: string; projectTitle: string; projectId: string }[] = [];
    projects.forEach(p => {
      if (p.creatorId !== userId && !p.skillContributors.some(s => s.userId === userId)) return;
      p.auditHistory.slice(0, 3).forEach(a => {
        if (a.userId === userId) {
          logs.push({ action: a.action, details: a.details, timestamp: a.timestamp, projectTitle: p.title, projectId: p.id });
        }
      });
    });
    return logs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()).slice(0, 8);
  }, [projects, userId]);

  const totalFundingRaised = useMemo(() => createdProjects.reduce((s, p) => s + p.fundingRaised, 0), [createdProjects]);
  const completedCount = useMemo(() => createdProjects.filter(p => p.status === ProjectStatus.COMPLETED).length, [createdProjects]);
  const completionRate = createdProjects.length > 0 ? Math.round((completedCount / createdProjects.length) * 100) : 0;
  const totalContributions = activeContributions.length + completedContributions.length;

  const derivedSkills = useMemo(() => {
    if (user?.skills && user.skills.length > 0) return user.skills;
    const skills: string[] = [];
    projects.forEach(p => {
      p.skillContributors.filter(s => s.userId === userId).forEach(s => {
        if (!skills.includes(s.specificSkill)) skills.push(s.specificSkill);
        if (!skills.includes(s.skillCategory)) skills.push(s.skillCategory);
      });
    });
    return skills;
  }, [user, projects, userId]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-40">
        <div className="space-y-4 text-center">
          <div className="w-12 h-12 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-[11px] font-black text-slate-400 uppercase tracking-widest">Loading Profile</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <div className="p-20 text-center font-black text-slate-300 text-[11px] uppercase tracking-widest">Profile not found.</div>;
  }

  const joinedDate = user.joinDate ? formatDate(user.joinDate) : null;
  const memberSince = joinedDate || 'Member';

  return (
    <div className="max-w-6xl mx-auto pb-24 text-left">
      <button onClick={onBack} className="mb-8 flex items-center gap-2 text-slate-400 hover:text-slate-900 transition-colors font-black text-[10px] uppercase tracking-widest">
        <ArrowLeft className="w-3.5 h-3.5" /> Back to Registry
      </button>

      {/* ── HERO CARD ── */}
      <div className="bg-white border border-slate-100 rounded-[3.5rem] overflow-hidden shadow-xl shadow-slate-100/40 mb-10">
        <div className="h-3 bg-gradient-to-r from-indigo-600 via-blue-500 to-violet-600" />
        <div className="p-10 md:p-14">
          <div className="flex flex-col md:flex-row gap-10 items-start">
            {/* Avatar */}
            <div className="shrink-0">
              <div className="w-32 h-32 md:w-44 md:h-44 rounded-[2.5rem] bg-slate-100 overflow-hidden border-4 border-white shadow-2xl shadow-indigo-100">
                <img src={user.avatar} alt={user.name} className="w-full h-full object-cover" />
              </div>
            </div>

            {/* Identity */}
            <div className="flex-1 min-w-0 space-y-6">
              <div className="space-y-3">
                <div className="flex flex-wrap items-start gap-3">
                  <h1 className="text-4xl md:text-5xl font-black text-slate-900 tracking-tighter leading-none">{user.name}</h1>
                  <div className="flex flex-wrap gap-2 items-center mt-1">
                    {(user.role || []).map(r => (
                      <span key={r} className="px-3 py-1 bg-indigo-600 text-white text-[10px] font-black uppercase tracking-widest rounded-xl shadow-lg shadow-indigo-200">
                        {ROLE_LABELS[r] || r}
                      </span>
                    ))}
                  </div>
                </div>
                {user.currentRole && (
                  <p className="text-base font-black text-indigo-600 uppercase tracking-[0.15em] text-[12px]">{user.currentRole}</p>
                )}
                {user.bio && (
                  <p className="text-lg text-slate-500 font-medium leading-relaxed italic max-w-3xl">"{user.bio}"</p>
                )}
              </div>

              {/* Meta row */}
              <div className="flex flex-wrap items-center gap-6 text-[11px] font-black text-slate-400 uppercase tracking-widest">
                {user.location && (
                  <span className="flex items-center gap-2"><MapPin className="w-3.5 h-3.5 text-indigo-400" />{user.location}</span>
                )}
                {joinedDate && (
                  <span className="flex items-center gap-2"><Calendar className="w-3.5 h-3.5 text-indigo-400" />Joined {memberSince}</span>
                )}
                <span className="flex items-center gap-2"><Shield className="w-3.5 h-3.5 text-emerald-500" />Rep {user.reputation}</span>
                {user.email && (
                  <span className="flex items-center gap-2"><Mail className="w-3.5 h-3.5 text-slate-300" />{user.email}</span>
                )}
              </div>

              {/* Social links */}
              {user.socialLinks && user.socialLinks.length > 0 && (
                <div className="flex flex-wrap gap-3 pt-2 border-t border-slate-50">
                  {user.socialLinks.map(link => (
                    <a key={link.id} href={link.url} target="_blank" rel="noopener noreferrer"
                      className="flex items-center gap-2 px-4 py-2 bg-slate-50 border border-slate-100 rounded-2xl text-[11px] font-black text-slate-500 hover:bg-indigo-50 hover:border-indigo-100 hover:text-indigo-600 transition-all uppercase tracking-widest">
                      {linkIcon(link.label)}{link.label}
                    </a>
                  ))}
                </div>
              )}
            </div>

            {/* Reputation badge (desktop) */}
            <div className="hidden md:flex flex-col items-center justify-center w-28 h-28 rounded-[2rem] bg-slate-950 text-white shadow-2xl shadow-slate-900/20 shrink-0">
              <Star className="w-6 h-6 text-yellow-400 mb-1" fill="currentColor" />
              <p className="text-3xl font-black">{user.reputation}</p>
              <p className="text-[9px] font-black text-slate-500 uppercase tracking-widest mt-0.5">Rep Score</p>
            </div>
          </div>
        </div>
      </div>

      {/* ── STATS ROW ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-10">
        <StatCard label="Projects Created" value={createdProjects.length} sub={`${completedCount} completed`} icon={<Briefcase className="w-5 h-5" />} />
        <StatCard label="Skill Contributions" value={totalContributions} sub={`${activeContributions.length} active`} icon={<Zap className="w-5 h-5" />} />
        <StatCard label="Funding Raised" value={formatCurrency(totalFundingRaised)} sub="across all projects" icon={<DollarSign className="w-5 h-5" />} />
        <StatCard label="Completion Rate" value={`${completionRate}%`} sub={`${completedCount} of ${createdProjects.length}`} icon={<Target className="w-5 h-5" />} />
      </div>

      {/* ── MAIN CONTENT ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">

        {/* LEFT COLUMN */}
        <div className="lg:col-span-4 space-y-8">

          {/* About */}
          {user.workDescription && (
            <div className="bg-white border border-slate-100 rounded-[2.5rem] p-8 shadow-sm space-y-4">
              <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.3em] flex items-center gap-2"><BookOpen className="w-4 h-4" /> About</h3>
              <p className="text-slate-600 font-medium leading-relaxed text-[15px] italic border-l-4 border-indigo-100 pl-5">
                "{user.workDescription}"
              </p>
            </div>
          )}

          {/* Skills & Expertise */}
          {(derivedSkills.length > 0 || (user.expertise && user.expertise.length > 0)) && (
            <div className="bg-white border border-slate-100 rounded-[2.5rem] p-8 shadow-sm space-y-6">
              <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.3em] flex items-center gap-2"><Layers className="w-4 h-4" /> Skills & Expertise</h3>
              {user.expertise && user.expertise.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[9px] font-black text-slate-300 uppercase tracking-widest">Domains</p>
                  <div className="flex flex-wrap gap-2">
                    {user.expertise.map(e => (
                      <span key={e} className="px-3 py-1.5 bg-indigo-600 text-white text-[11px] font-bold rounded-xl tracking-wide">{e}</span>
                    ))}
                  </div>
                </div>
              )}
              {derivedSkills.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[9px] font-black text-slate-300 uppercase tracking-widest">Technologies & Tools</p>
                  <div className="flex flex-wrap gap-2">
                    {derivedSkills.map(s => <SkillTag key={s} label={s} />)}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Performance Metrics */}
          <div className="bg-slate-950 text-white rounded-[2.5rem] p-8 space-y-8 shadow-2xl">
            <h3 className="text-[10px] font-black text-indigo-400 uppercase tracking-[0.3em] flex items-center gap-2"><BarChart3 className="w-4 h-4" /> Performance</h3>
            <div className="space-y-5">
              {user.updateConsistency !== undefined && (
                <div className="space-y-2">
                  <div className="flex justify-between text-[10px] font-black uppercase tracking-widest text-slate-400">
                    <span>Update Consistency</span><span className="text-white">{user.updateConsistency}%</span>
                  </div>
                  <div className="h-2 bg-white/5 rounded-full overflow-hidden">
                    <div className="h-full bg-indigo-500 rounded-full shadow-lg shadow-indigo-500/50 transition-all" style={{ width: `${user.updateConsistency}%` }} />
                  </div>
                </div>
              )}
              {user.pastProjectsCount && (
                <div className="flex justify-between items-center pt-2 border-t border-white/5">
                  <div className="space-y-1">
                    <p className="text-3xl font-black">{user.pastProjectsCount.completed}</p>
                    <p className="text-[9px] font-black text-slate-500 uppercase tracking-widest">Completed</p>
                  </div>
                  <div className="text-right space-y-1">
                    <p className="text-3xl font-black">{user.pastProjectsCount.failed}</p>
                    <p className="text-[9px] font-black text-slate-500 uppercase tracking-widest">Failed</p>
                  </div>
                </div>
              )}
              <div className="pt-2 border-t border-white/5 space-y-2">
                <div className="flex justify-between text-[10px] font-black uppercase tracking-widest text-slate-400">
                  <span>Trust Integrity</span><span className="text-emerald-400">Verified</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  <span className="text-[11px] text-slate-400 font-medium capitalize">{(user.verificationStatus || '').replace('_', ' ').toLowerCase()}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Recent Activity Timeline */}
          {recentActivity.length > 0 && (
            <div className="bg-white border border-slate-100 rounded-[2.5rem] p-8 shadow-sm space-y-6">
              <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.3em] flex items-center gap-2"><Activity className="w-4 h-4" /> Activity</h3>
              <div className="space-y-4">
                {recentActivity.map((a, i) => (
                  <button key={i} onClick={() => onSelectProject(a.projectId)} className="w-full text-left flex items-start gap-3 group">
                    <div className="w-2 h-2 rounded-full bg-indigo-400 mt-2 shrink-0 group-hover:bg-indigo-600 transition-colors" />
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-[11px] font-black text-slate-600 group-hover:text-indigo-600 transition-colors truncate">{a.details}</p>
                      <p className="text-[10px] text-slate-300 truncate">{a.projectTitle}</p>
                      <p className="text-[9px] text-slate-300 font-medium">{new Date(a.timestamp).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN */}
        <div className="lg:col-span-8 space-y-16">

          {/* Created Projects */}
          <section className="space-y-8">
            <div className="flex items-center justify-between">
              <h3 className="text-2xl font-black text-slate-900 uppercase tracking-tight flex items-center gap-3">
                <Briefcase className="w-7 h-7 text-indigo-600" /> Created Projects
              </h3>
              <span className="text-[11px] font-black text-slate-400 bg-slate-50 border border-slate-100 px-3 py-1.5 rounded-xl uppercase tracking-widest">{createdProjects.length} total</span>
            </div>
            <div className="grid grid-cols-1 gap-5">
              {createdProjects.length === 0 ? (
                <div className="py-16 text-center bg-slate-50 border-2 border-dashed border-slate-100 rounded-[2.5rem] text-[10px] font-black text-slate-300 uppercase tracking-widest">No projects created yet.</div>
              ) : createdProjects.map(p => {
                const pct = Math.min(100, Math.round((p.fundingRaised / p.fundingGoal) * 100));
                const completedMilestones = p.milestones.filter(m => m.status === 'COMPLETED').length;
                return (
                  <div key={p.id} onClick={() => onSelectProject(p.id)}
                    className="group bg-white border border-slate-100 rounded-[2.5rem] p-8 shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all cursor-pointer">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1 min-w-0 space-y-4">
                        <div className="flex flex-wrap items-center gap-3">
                          <h4 className="font-black text-slate-900 text-xl group-hover:text-indigo-600 transition-colors uppercase tracking-tight leading-tight">{p.title}</h4>
                          <span className={`px-3 py-1 rounded-xl text-[10px] font-black uppercase tracking-widest ${STATUS_STYLES[p.status] || STATUS_STYLES.REVIEW}`}>{p.status}</span>
                          <span className="px-3 py-1 bg-slate-50 border border-slate-100 rounded-xl text-[10px] font-black text-slate-400 uppercase tracking-widest">{p.category}</span>
                        </div>
                        <p className="text-slate-500 font-medium italic text-[15px]">"{p.oneLineSummary}"</p>
                        <div className="space-y-2">
                          <div className="flex justify-between text-[10px] font-black text-slate-400 uppercase tracking-widest">
                            <span>{formatCurrency(p.fundingRaised)} raised</span>
                            <span>{pct}% of {formatCurrency(p.fundingGoal)}</span>
                          </div>
                          <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div className={`h-full rounded-full transition-all ${pct >= 100 ? 'bg-emerald-500' : 'bg-indigo-500'}`} style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">
                          <span className="flex items-center gap-1.5"><Users className="w-3.5 h-3.5" />{p.backerIds.length} backers</span>
                          <span className="flex items-center gap-1.5"><Target className="w-3.5 h-3.5" />{completedMilestones}/{p.milestones.length} milestones</span>
                          <span className="flex items-center gap-1.5"><Activity className="w-3.5 h-3.5" />Rep {p.reputationScore}</span>
                        </div>
                      </div>
                      <ChevronRight className="w-7 h-7 text-slate-200 group-hover:text-indigo-600 transition-colors shrink-0 mt-1" />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Active Skill Contributions */}
          {activeContributions.length > 0 && (
            <section className="space-y-8">
              <h3 className="text-2xl font-black text-slate-900 uppercase tracking-tight flex items-center gap-3">
                <Zap className="w-7 h-7 text-indigo-600" /> Active Contributions
              </h3>
              <div className="space-y-5">
                {activeContributions.map((c, i) => (
                  <div key={i} onClick={() => onSelectProject(c.project.id)}
                    className="bg-white border-2 border-indigo-50 rounded-[2.5rem] p-8 flex items-start gap-8 hover:shadow-xl transition-all cursor-pointer group hover:border-indigo-200">
                    <div className="w-14 h-14 bg-indigo-600 text-white rounded-2xl flex items-center justify-center shadow-xl shadow-indigo-200 shrink-0">
                      <Clock className="w-7 h-7" />
                    </div>
                    <div className="flex-1 min-w-0 space-y-2">
                      <p className="text-[10px] font-black text-indigo-500 uppercase tracking-[0.2em]">Active · {c.skill}</p>
                      <h4 className="font-black text-slate-900 text-xl tracking-tight group-hover:text-indigo-600 transition-colors truncate">{c.project.title}</h4>
                      <div className="flex flex-wrap gap-3">
                        <span className="text-[11px] text-slate-400 font-bold">{c.commitment}</span>
                        <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-widest ${STATUS_STYLES[c.project.status] || STATUS_STYLES.REVIEW}`}>{c.project.status}</span>
                        <span className="text-[11px] text-slate-400 font-bold">{c.project.category}</span>
                      </div>
                    </div>
                    <ChevronRight className="w-6 h-6 text-slate-200 group-hover:text-indigo-600 transition-colors shrink-0 mt-1" />
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Completed / Ended Contributions */}
          {completedContributions.length > 0 && (
            <section className="space-y-8">
              <h3 className="text-2xl font-black text-slate-900 uppercase tracking-tight flex items-center gap-3">
                <Award className="w-7 h-7 text-indigo-600" /> Contribution History
              </h3>
              <div className="space-y-4">
                {completedContributions.map((c, i) => (
                  <div key={i} onClick={() => onSelectProject(c.project.id)}
                    className="bg-slate-50 border border-slate-100 rounded-[2.5rem] p-7 flex items-start gap-7 cursor-pointer group hover:bg-white hover:shadow-lg hover:border-slate-200 transition-all">
                    <div className={`w-14 h-14 rounded-2xl flex items-center justify-center text-white shrink-0 shadow-lg ${c.status === 'COMPLETED' ? 'bg-emerald-500 shadow-emerald-200' : 'bg-rose-500 shadow-rose-200'}`}>
                      {c.status === 'COMPLETED' ? <CheckCircle2 className="w-7 h-7" /> : <XCircle className="w-7 h-7" />}
                    </div>
                    <div className="flex-1 min-w-0 space-y-2">
                      <p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">{c.status === 'COMPLETED' ? 'Completed' : 'Ended Early'} · {c.skill}</p>
                      <h4 className="font-black text-slate-800 text-lg tracking-tight group-hover:text-indigo-600 transition-colors truncate">{c.project.title}</h4>
                      {c.note && (
                        <p className="text-[13px] text-slate-500 italic border-l-4 border-emerald-100 pl-4">"{c.note}"</p>
                      )}
                      <span className="text-[11px] text-slate-400 font-bold">{c.project.category}</span>
                    </div>
                    <ChevronRight className="w-6 h-6 text-slate-200 group-hover:text-indigo-600 transition-colors shrink-0 mt-1" />
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Empty state */}
          {createdProjects.length === 0 && activeContributions.length === 0 && completedContributions.length === 0 && (
            <div className="py-24 text-center bg-slate-50 border-2 border-dashed border-slate-100 rounded-[3rem]">
              <Heart className="w-10 h-10 text-slate-200 mx-auto mb-4" />
              <p className="text-[11px] font-black text-slate-300 uppercase tracking-widest">No project activity yet.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default UserProfile;
