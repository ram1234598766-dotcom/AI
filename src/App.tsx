import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { BookOpen, BrainCircuit, CalendarDays, CheckCircle2, Download, FileText, GraduationCap, Home, LockKeyhole, Menu, Plus, Settings, ShieldCheck, Trash2 } from "lucide-react";
import { validateCurriculumProfile, type CurriculumProfile } from "./domain/profile";
import { pendingTasks, sortTasks, toggleTask, type StudyTask } from "./domain/tasks";
import { clearLocalData, createId, exportLocalData, readLocal, STORAGE_KEYS, writeLocal, type StudyNote } from "./services/local-store";
import { detectDeviceCapabilities, type DeviceCapabilities } from "./services/device-capabilities";

type Page = "home" | "curriculum" | "notes" | "planner" | "ai" | "privacy";
const pages: { id: Page; label: string; icon: typeof Home }[] = [
  { id: "home", label: "Overview", icon: Home },
  { id: "curriculum", label: "My curriculum", icon: BookOpen },
  { id: "notes", label: "Study notes", icon: FileText },
  { id: "planner", label: "Study planner", icon: CalendarDays },
  { id: "ai", label: "Local AI readiness", icon: BrainCircuit },
  { id: "privacy", label: "Settings & privacy", icon: Settings },
];
const currentPage = (): Page => {
  const value = window.location.hash.replace(/^#\/?/u, "") as Page;
  return pages.some((page) => page.id === value) ? value : "home";
};
function downloadFile(name: string, content: string, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function App() {
  const [page, setPage] = useState<Page>(currentPage);
  const [profile, setProfile] = useState<CurriculumProfile | null>(() => readLocal<CurriculumProfile | null>(STORAGE_KEYS.profile, null));
  const [notes, setNotes] = useState<StudyNote[]>(() => readLocal(STORAGE_KEYS.notes, []));
  const [tasks, setTasks] = useState<StudyTask[]>(() => readLocal(STORAGE_KEYS.tasks, []));
  const [device, setDevice] = useState<DeviceCapabilities | null>(null);
  const [message, setMessage] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const onHash = () => setPage(currentPage());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => { void detectDeviceCapabilities().then(setDevice); }, []);
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(""), 2400);
    return () => window.clearTimeout(timer);
  }, [message]);

  const navigate = (next: Page) => {
    window.location.hash = `/${next}`;
    setPage(next);
    setMenuOpen(false);
  };
  const saveNotes = (value: StudyNote[]) => {
    if (writeLocal(STORAGE_KEYS.notes, value)) setNotes(value);
    else setMessage("Browser storage is unavailable or full.");
  };
  const saveTasks = (value: StudyTask[]) => {
    if (writeLocal(STORAGE_KEYS.tasks, value)) setTasks(value);
    else setMessage("Browser storage is unavailable or full.");
  };

  return <div className="shell">
    <aside className={`sidebar ${menuOpen ? "open" : ""}`}>
      <a className="brand" href="#/home" onClick={() => navigate("home")}><span className="brand-mark">S</span><span><b>Smart Learning</b><small>ASSISTANT</small></span></a>
      <p className="nav-label">LEARNING SPACE</p>
      <nav>{pages.map(({ id, label, icon: Icon }) => <button key={id} className={page === id ? "nav-link active" : "nav-link"} aria-current={page === id ? "page" : undefined} onClick={() => navigate(id)}><Icon size={17}/>{label}</button>)}</nav>
      <div className="privacy-hint"><ShieldCheck size={17}/> Your notes and plans stay in this browser in this preview.</div>
    </aside>
    {menuOpen && <button className="backdrop" aria-label="Close navigation" onClick={() => setMenuOpen(false)}/>}
    <main className="main">
      <header className="topbar"><button className="menu" onClick={() => setMenuOpen(!menuOpen)} aria-label="Toggle menu"><Menu size={18}/></button><span>Workspace / <b>{pages.find((item) => item.id === page)?.label}</b></span><small>● Local preview · 0.2.0</small></header>
      <div className="content">
        {page === "home" && <Dashboard profile={profile} notes={notes} tasks={tasks} navigate={navigate}/>}
        {page === "curriculum" && <Curriculum profile={profile} onSave={(value) => {
          if (writeLocal(STORAGE_KEYS.profile, value)) { setProfile(value); setMessage("Curriculum profile saved on this device."); }
          else setMessage("Could not save profile in this browser.");
        }}/>}
        {page === "notes" && <Notes notes={notes} onSave={saveNotes}/>}
        {page === "planner" && <Planner tasks={tasks} onSave={saveTasks}/>}
        {page === "ai" && <AiReadiness device={device}/>}
        {page === "privacy" && <Privacy onExport={() => downloadFile("smart-learning-data.json", JSON.stringify(exportLocalData(), null, 2), "application/json")} onClear={() => {
          if (window.confirm("Clear this app's profile, notes and tasks from this browser?")) {
            clearLocalData(); setProfile(null); setNotes([]); setTasks([]); setMessage("Local data cleared.");
          }
        }}/>}
      </div>
      <footer>Smart Learning Assistant <span>Local-only data · No AI model connected</span></footer>
    </main>
    <nav className="mobile-nav">{pages.filter((item) => item.id !== "privacy").map(({ id, label, icon: Icon }) => <button key={id} className={page === id ? "active" : ""} onClick={() => navigate(id)}><Icon size={17}/><small>{label.replace("My ", "")}</small></button>)}</nav>
    <div className={message ? "toast show" : "toast"} role="status" aria-live="polite">{message}</div>
  </div>;
}

function PageHeading({ eyebrow, title, text }: { eyebrow: string; title: string; text: string }) {
  return <header className="page-heading"><div>{eyebrow}</div><h1>{title}</h1><p>{text}</p></header>;
}
function Card({ children }: { children: ReactNode }) { return <section className="card">{children}</section>; }
function Empty({ title, text }: { title: string; text: string }) { return <div className="empty"><b>{title}</b><span>{text}</span></div>; }
function Status({ title, value, good = false }: { title: string; value: string; good?: boolean }) {
  return <div className="status"><b>{title}</b><span className={good ? "good" : "pending"}>{value}</span></div>;
}
function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>;
}

function Dashboard({ profile, notes, tasks, navigate }: { profile: CurriculumProfile | null; notes: StudyNote[]; tasks: StudyTask[]; navigate: (page: Page) => void }) {
  const shortcuts = [
    { id: "curriculum" as const, title: "Curriculum profile", text: "Set board, class and academic session.", icon: GraduationCap },
    { id: "notes" as const, title: "Study notes", text: "Create and organize revision notes.", icon: FileText },
    { id: "planner" as const, title: "Study planner", text: "Plan work and track completion.", icon: CalendarDays },
    { id: "ai" as const, title: "Local AI readiness", text: "Check browser support honestly.", icon: BrainCircuit },
  ];
  return <>
    <section className="hero"><div className="eyebrow">YOUR LEARNING WORKSPACE</div><h1>Make every study<br/> session count.</h1><p>A focused place to organize your curriculum, build revision notes and plan learning — with your data kept on this device.</p><div className="actions"><button className="primary" onClick={() => navigate("curriculum")}>Set up curriculum</button><button className="secondary" onClick={() => navigate("planner")}>Plan a study session</button></div></section>
    <div className="stats">
      <div className="stat"><small>CURRICULUM PROFILE</small><b>{profile ? `Class ${profile.grade}` : "Not set"}</b><span>{profile ? `${profile.board} · ${profile.session}` : "Choose your board and class"}</span></div>
      <div className="stat"><small>SAVED NOTES</small><b>{notes.length}</b><span>Stored in this browser</span></div>
      <div className="stat"><small>TASKS REMAINING</small><b>{pendingTasks(tasks).length}</b><span>{tasks.length - pendingTasks(tasks).length} completed</span></div>
    </div>
    <div className="section-title"><h2>Learning tools</h2><small>FIRST IMPLEMENTATION SLICE</small></div>
    <div className="shortcuts">{shortcuts.map(({ id, title, text, icon: Icon }) => <button className="shortcut" key={id} onClick={() => navigate(id)}><Icon size={20}/><b>{title}</b><small>{text}</small></button>)}</div>
    <div className="columns"><Card><h2>Upcoming study tasks</h2>{pendingTasks(sortTasks(tasks)).slice(0, 4).map((task) => <div className="task-row" key={task.id}><b>{task.title}</b><small>{task.subject || task.dueDate || "No details"}</small></div>)}{pendingTasks(tasks).length === 0 && <Empty title="No tasks scheduled" text="Add a study task when you are ready."/>}</Card><Card><h2>Platform status</h2><Status title="Local profile, notes and tasks" value="Working" good/><Status title="Official syllabus ingestion" value="Not implemented"/><Status title="Actual local AI inference" value="Not connected"/><Status title="Cloud synchronization" value="Off"/></Card></div>
  </>;
}

function Curriculum({ profile, onSave }: { profile: CurriculumProfile | null; onSave: (value: CurriculumProfile) => void }) {
  const [board, setBoard] = useState(profile?.board ?? "CBSE");
  const [grade, setGrade] = useState(String(profile?.grade ?? 11));
  const [session, setSession] = useState(profile?.session ?? "2026–27");
  const [medium, setMedium] = useState(profile?.medium ?? "English");
  const [error, setError] = useState("");
  function submit(event: FormEvent) {
    event.preventDefault();
    const result = validateCurriculumProfile({ board, grade, session, medium, updatedAt: new Date().toISOString() });
    if (!result.success) { setError(result.error.issues[0]?.message ?? "Check the profile values."); return; }
    setError(""); onSave(result.data);
  }
  return <>
    <PageHeading eyebrow="PERSONALIZE LEARNING" title="Your curriculum profile" text="Choose your academic path. These preferences are saved locally and do not mean that syllabus content has been imported."/>
    <div className="columns"><Card><h2>Academic details</h2><form className="form" onSubmit={submit}>
      <Field label="Education board"><select value={board} onChange={(e) => setBoard(e.target.value as typeof board)}><option>CBSE</option><option>CISCE / ICSE</option><option>State Board</option><option>Other</option></select></Field>
      <Field label="Class / grade"><select value={grade} onChange={(e) => setGrade(e.target.value)}>{Array.from({length:12},(_,i)=>i+1).map((n)=><option key={n} value={n}>{n}</option>)}</select></Field>
      <Field label="Academic session"><select value={session} onChange={(e)=>setSession(e.target.value)}><option>2026–27</option><option>2027–28</option><option>2025–26</option></select></Field>
      <Field label="Medium"><select value={medium} onChange={(e)=>setMedium(e.target.value as typeof medium)}><option>English</option><option>Hindi</option><option>Other</option></select></Field>
      {error && <p className="error" role="alert">{error}</p>}<button className="primary" type="submit"><CheckCircle2 size={15}/> Save profile</button>
    </form></Card><Card><h2>Official curriculum portals</h2><Source title="CBSE Academic" href="https://cbseacademic.nic.in/"/><Source title="CBSE official portal" href="https://www.cbse.gov.in/"/><Source title="NCERT" href="https://ncert.nic.in/"/><p className="callout">No official curriculum document has been retrieved or verified yet. Chapter lists are not generated from guesses.</p></Card></div>
  </>;
}
function Source({ title, href }: { title: string; href: string }) { return <div className="source"><b>{title}</b><a href={href} target="_blank" rel="noopener noreferrer">Visit official site ↗</a></div>; }

function Notes({ notes, onSave }: { notes: StudyNote[]; onSave: (items: StudyNote[]) => void }) {
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) return;
    const now = new Date().toISOString();
    onSave([{ id: createId(), title: title.trim(), content: content.trim(), createdAt: now, updatedAt: now }, ...notes]);
    setTitle(""); setContent("");
  }
  return <>
    <PageHeading eyebrow="PERSONAL KNOWLEDGE BASE" title="Study notes" text="Collect useful explanations, formulas and revision points. Your notes are stored in this browser."/>
    <div className="columns"><Card><h2>Create a note</h2><form className="form" onSubmit={submit}><Field label="Note title"><input required maxLength={100} value={title} onChange={(e)=>setTitle(e.target.value)} placeholder="e.g. Elasticity — key ideas"/></Field><Field label="Note content"><textarea maxLength={12000} rows={8} value={content} onChange={(e)=>setContent(e.target.value)} placeholder="Write your revision notes..."/></Field><button className="primary" type="submit" disabled={!title.trim()}><Plus size={15}/> Save note</button></form></Card><Card><h2>Your saved notes <small className="subtle">{notes.length} total</small></h2>{notes.length ? notes.map((note)=><article className="note" key={note.id}><div><b>{note.title}</b><small>{new Date(note.createdAt).toLocaleDateString()}</small></div><p>{note.content || "No note content."}</p><button className="text-button" onClick={()=>downloadFile(`${note.title}.txt`,`${note.title}\n\n${note.content}`)}><Download size={14}/> Export</button><button className="text-button danger" onClick={()=>onSave(notes.filter((item)=>item.id!==note.id))}><Trash2 size={14}/> Delete</button></article>):<Empty title="No saved notes yet" text="Create your first note using the form."/>}</Card></div>
  </>;
}

function Planner({ tasks, onSave }: { tasks: StudyTask[]; onSave: (items: StudyTask[]) => void }) {
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [dueDate, setDueDate] = useState("");
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) return;
    onSave([{id:createId(),title:title.trim(),subject:subject.trim(),dueDate,completed:false,createdAt:new Date().toISOString()},...tasks]);
    setTitle(""); setSubject(""); setDueDate("");
  }
  return <>
    <PageHeading eyebrow="BUILD A STEADY ROUTINE" title="Study planner" text="Turn a big study goal into a clear next step. Tasks stay on this device."/>
    <div className="columns"><Card><h2>Add a study task</h2><form className="form" onSubmit={submit}><Field label="Task"><input required maxLength={120} value={title} onChange={(e)=>setTitle(e.target.value)} placeholder="e.g. Revise the stress-strain graph"/></Field><Field label="Subject (optional)"><input maxLength={60} value={subject} onChange={(e)=>setSubject(e.target.value)} placeholder="Physics"/></Field><Field label="Due date (optional)"><input type="date" value={dueDate} onChange={(e)=>setDueDate(e.target.value)}/></Field><button className="primary" type="submit" disabled={!title.trim()}><Plus size={15}/> Add task</button></form></Card><Card><h2>Your study tasks</h2><p className="subtle">{pendingTasks(tasks).length} remaining · {tasks.length-pendingTasks(tasks).length} completed</p>{sortTasks(tasks).map((task)=><div className="task-row" key={task.id}><label className="check-task"><input type="checkbox" checked={task.completed} onChange={(e)=>onSave(toggleTask(tasks,task.id,e.target.checked))}/><span className={task.completed?"completed":""}>{task.title}<small>{[task.subject,task.dueDate].filter(Boolean).join(" · ")}</small></span></label><button className="text-button danger" aria-label={`Remove ${task.title}`} onClick={()=>onSave(tasks.filter((item)=>item.id!==task.id))}>Remove</button></div>)}{tasks.length===0 && <Empty title="Planner is clear" text="Add your first study task to begin."/>}</Card></div>
  </>;
}

function AiReadiness({ device }: { device: DeviceCapabilities | null }) {
  const rows = [
    ["WebGPU API", device?.webgpu === "available" ? "API available" : "Not detected"],
    ["WebAssembly", device?.webAssembly ? "Available" : "Unavailable"],
    ["Web Workers", device?.workers ? "Available" : "Unavailable"],
    ["Local model", "Not installed"],
    ["Live inference", "Not active"],
  ];
  return <>
    <PageHeading eyebrow="TRANSPARENT CAPABILITY CHECKS" title="Local AI readiness" text="Browser feature checks only. This does not download a model or claim that AI inference is running."/>
    <Card>{rows.map(([name,value])=><Status key={name} title={name} value={value} good={value==="Available"||value==="API available"}/>)}<p className="callout">WebGPU availability alone does not establish model compatibility or sufficient memory. A model manager must check requirements, obtain download consent and complete a real test inference before marking a model ready.</p></Card>
  </>;
}

function Privacy({ onExport, onClear }: { onExport: () => void; onClear: () => void }) {
  return <>
    <PageHeading eyebrow="YOUR DATA, YOUR CHOICE" title="Settings & privacy" text="This preview stores profile, notes and tasks in your browser only. No account or cloud sync is configured."/>
    <div className="columns"><Card><h2>Local data controls</h2><p className="subtle">Export a copy before clearing app data.</p><div className="actions"><button className="primary" onClick={onExport}><Download size={15}/> Export my data</button><button className="secondary" onClick={onClear}><Trash2 size={15}/> Clear local data</button></div></Card><Card><h2>Privacy summary</h2><Status title="Browser storage" value="On" good/><Status title="Cloud synchronization" value="Not configured"/><Status title="AI provider" value="Not connected"/><Status title="Analytics" value="Not added" good/></Card></div>
  </>;
}
