import {
  INITIAL_SETTINGS,
  INITIAL_PROJECTS,
  INITIAL_EXPERIENCE,
  INITIAL_EDUCATION,
  INITIAL_BLOGS,
  type SiteSettings,
  type ProjectItem,
  type ExperienceItem,
  type EducationItem,
  type BlogItem,
} from "../data/portfolioData";
import { deepClone, hasDangerousKeys, sanitizeEmail, sanitizeHttpUrl } from "./utils";

const STORAGE_KEYS = {
  SETTINGS: "folio_cms_settings_v3",
  PROJECTS: "folio_cms_projects_v3",
  EXPERIENCE: "folio_cms_experience_v3",
  EDUCATION: "folio_cms_education_v3",
  BLOGS: "folio_cms_blogs_v3",
};

export class CMSStore {
  private static instance: CMSStore;
  private settings!: SiteSettings;
  private projects!: ProjectItem[];
  private experience!: ExperienceItem[];
  private education!: EducationItem[];
  private blogs!: BlogItem[];
  private listeners: (() => void)[] = [];
  private memoryFallback: Record<string, string> = {};
  private broadcastChannel: BroadcastChannel | null = null;

  private constructor() {
    this.reloadAllFromStorage();

    // Multi-window & cross-tab synchronization
    if (typeof window !== "undefined") {
      // 1. BroadcastChannel: instant zero-latency cross-tab signaling
      if (typeof BroadcastChannel !== "undefined") {
        try {
          this.broadcastChannel = new BroadcastChannel("folio_cms_sync");
          this.broadcastChannel.onmessage = (e) => {
            if (e.data?.type === "CMS_UPDATE") {
              this.reloadAllFromStorage();
              this.notify(false);
            }
          };
        } catch (err) {
          console.warn("[CMS] BroadcastChannel initialisation failed:", err);
        }
      }

      // 2. Storage event: fallback for standard multi-tab updates
      window.addEventListener("storage", (e) => {
        if (!e.key || Object.values(STORAGE_KEYS).includes(e.key)) {
          this.reloadAllFromStorage();
          this.notify(false);
        }
      });

      // 3. Focus / Visibility listener: re-check when returning to this tab
      const handleTabFocus = () => {
        this.reloadAllFromStorage();
        this.notify(false);
      };
      window.addEventListener("focus", handleTabFocus);
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") {
          handleTabFocus();
        }
      });
    }
  }

  private sanitizeSettings(candidate: Partial<SiteSettings>, base: SiteSettings): SiteSettings {
    const clampLimit = (val: unknown, fallback: number) => {
      const n = Number(val);
      return Number.isFinite(n) ? Math.max(1, Math.min(10, Math.round(n))) : fallback;
    };

    return {
      name: typeof candidate.name === "string" && candidate.name.trim() ? candidate.name.trim() : base.name,
      status: typeof candidate.status === "string" && candidate.status.trim() ? candidate.status.trim() : base.status,
      title: typeof candidate.title === "string" && candidate.title.trim() ? candidate.title.trim() : base.title,
      bio: typeof candidate.bio === "string" && candidate.bio.trim() ? candidate.bio.trim() : base.bio,
      location:
        typeof candidate.location === "string" && candidate.location.trim()
          ? candidate.location.trim()
          : base.location,
      email: sanitizeEmail(candidate.email, base.email),
      github: sanitizeHttpUrl(candidate.github, base.github),
      linkedin: sanitizeHttpUrl(candidate.linkedin, base.linkedin),
      featuredProjectsLimit: clampLimit(candidate.featuredProjectsLimit, base.featuredProjectsLimit),
      featuredExperienceLimit: clampLimit(candidate.featuredExperienceLimit, base.featuredExperienceLimit),
      featuredBlogsLimit: clampLimit(candidate.featuredBlogsLimit, base.featuredBlogsLimit),
    };
  }

  private isValidStoredShape<T>(parsed: unknown, fallback: T): parsed is T {
    if (hasDangerousKeys(parsed)) return false;
    if (Array.isArray(fallback)) {
      return (
        Array.isArray(parsed) &&
        parsed.every((item) => item !== null && typeof item === "object" && !Array.isArray(item))
      );
    }
    return Boolean(parsed && typeof parsed === "object" && !Array.isArray(parsed));
  }

  public reloadAllFromStorage() {
    this.settings = this.sanitizeSettings(
      this.loadFromStorage(STORAGE_KEYS.SETTINGS, INITIAL_SETTINGS),
      INITIAL_SETTINGS
    );
    this.projects = this.loadFromStorage(STORAGE_KEYS.PROJECTS, INITIAL_PROJECTS);
    this.experience = this.loadFromStorage(STORAGE_KEYS.EXPERIENCE, INITIAL_EXPERIENCE);
    this.education = this.loadFromStorage(STORAGE_KEYS.EDUCATION, INITIAL_EDUCATION);
    this.blogs = this.loadFromStorage(STORAGE_KEYS.BLOGS, INITIAL_BLOGS);

    // One-time auto-migration to backfill missing default experience items for cached sessions
    const MIGRATION_KEY = "folio_cms_migrated_v2";
    if (typeof window !== "undefined" && !window.localStorage.getItem(MIGRATION_KEY)) {
      const existingExpIds = new Set(this.experience.map((e) => e.id));
      const missingExp = INITIAL_EXPERIENCE.filter((e) => !existingExpIds.has(e.id));
      if (missingExp.length > 0) {
        this.experience = [...this.experience, ...deepClone(missingExp)];
        this.saveToStorage(STORAGE_KEYS.EXPERIENCE, this.experience);
      }
      try {
        window.localStorage.setItem(MIGRATION_KEY, "true");
      } catch {
        // ignore
      }
    }
  }

  public static getInstance(): CMSStore {
    if (!CMSStore.instance) {
      CMSStore.instance = new CMSStore();
    }
    return CMSStore.instance;
  }

  private loadFromStorage<T>(key: string, fallback: T): T {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        const saved = localStorage.getItem(key);
        if (saved) {
          const parsed: unknown = JSON.parse(saved);
          if (this.isValidStoredShape(parsed, fallback)) {
            return parsed;
          }
          console.warn(`[CMS] Ignored invalid stored payload for ${key}`);
        }
      }
    } catch (e) {
      console.warn(`[CMS] LocalStorage read failed for ${key}, checking fallback:`, e);
    }

    if (this.memoryFallback[key]) {
      try {
        const parsed: unknown = JSON.parse(this.memoryFallback[key]);
        if (this.isValidStoredShape(parsed, fallback)) {
          return parsed;
        }
      } catch {
        // Fall back to default
      }
    }
    return deepClone(fallback);
  }

  private saveToStorage<T>(key: string, value: T) {
    const serialized = JSON.stringify(value);
    this.memoryFallback[key] = serialized;

    try {
      if (typeof window !== "undefined" && window.localStorage) {
        localStorage.setItem(key, serialized);
      }
    } catch (e) {
      console.warn(`[CMS] LocalStorage write failed for ${key}, retained in memory:`, e);
    }
  }

  private notify(broadcast = true) {
    this.listeners.forEach((fn) => fn());
    if (broadcast && this.broadcastChannel) {
      try {
        this.broadcastChannel.postMessage({ type: "CMS_UPDATE", timestamp: Date.now() });
      } catch (err) {
        console.warn("[CMS] BroadcastChannel post failed:", err);
      }
    }
  }

  public subscribe(fn: () => void): () => void {
    this.listeners.push(fn);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== fn);
    };
  }

  // --- Getters ---
  public getSettings(): SiteSettings {
    return { ...this.settings };
  }

  public getProjects(onlyFeatured = false): ProjectItem[] {
    const list = [...this.projects];
    if (onlyFeatured) {
      return list.filter((p) => p.featured).slice(0, this.settings.featuredProjectsLimit);
    }
    return list;
  }

  public getAllProjects(): ProjectItem[] {
    return [...this.projects];
  }

  public getExperience(onlyFeatured = false): ExperienceItem[] {
    const list = [...this.experience];
    if (onlyFeatured) {
      return list.filter((e) => e.featured).slice(0, this.settings.featuredExperienceLimit);
    }
    return list;
  }

  public getAllExperience(): ExperienceItem[] {
    return [...this.experience];
  }

  public getEducation(): EducationItem[] {
    return [...this.education];
  }

  public getBlogs(onlyFeatured = false): BlogItem[] {
    const list = [...this.blogs];
    if (onlyFeatured) {
      return list.filter((b) => b.featured).slice(0, this.settings.featuredBlogsLimit);
    }
    return list;
  }

  public getAllBlogs(): BlogItem[] {
    return [...this.blogs];
  }

  // --- Setters / Mutations ---
  public updateSettings(newSettings: Partial<SiteSettings>) {
    this.settings = this.sanitizeSettings({ ...this.settings, ...newSettings }, this.settings);
    this.saveToStorage(STORAGE_KEYS.SETTINGS, this.settings);
    this.notify();
  }

  // Projects
  public addProject(item: ProjectItem) {
    this.projects.unshift(item);
    this.saveToStorage(STORAGE_KEYS.PROJECTS, this.projects);
    this.notify();
  }

  public updateProject(id: string, updates: Partial<ProjectItem>) {
    this.projects = this.projects.map((p) => (p.id === id ? { ...p, ...updates } : p));
    this.saveToStorage(STORAGE_KEYS.PROJECTS, this.projects);
    this.notify();
  }

  public deleteProject(id: string) {
    this.projects = this.projects.filter((p) => p.id !== id);
    this.saveToStorage(STORAGE_KEYS.PROJECTS, this.projects);
    this.notify();
  }

  public toggleProjectFeatured(id: string) {
    this.projects = this.projects.map((p) => (p.id === id ? { ...p, featured: !p.featured } : p));
    this.saveToStorage(STORAGE_KEYS.PROJECTS, this.projects);
    this.notify();
  }

  // Experience
  public addExperience(item: ExperienceItem) {
    this.experience.unshift(item);
    this.saveToStorage(STORAGE_KEYS.EXPERIENCE, this.experience);
    this.notify();
  }

  public updateExperience(id: string, updates: Partial<ExperienceItem>) {
    this.experience = this.experience.map((e) => (e.id === id ? { ...e, ...updates } : e));
    this.saveToStorage(STORAGE_KEYS.EXPERIENCE, this.experience);
    this.notify();
  }

  public deleteExperience(id: string) {
    this.experience = this.experience.filter((e) => e.id !== id);
    this.saveToStorage(STORAGE_KEYS.EXPERIENCE, this.experience);
    this.notify();
  }

  public toggleExperienceFeatured(id: string) {
    this.experience = this.experience.map((e) => (e.id === id ? { ...e, featured: !e.featured } : e));
    this.saveToStorage(STORAGE_KEYS.EXPERIENCE, this.experience);
    this.notify();
  }

  // Education
  public addEducation(item: EducationItem) {
    this.education.unshift(item);
    this.saveToStorage(STORAGE_KEYS.EDUCATION, this.education);
    this.notify();
  }

  public updateEducation(id: string, updates: Partial<EducationItem>) {
    this.education = this.education.map((e) => (e.id === id ? { ...e, ...updates } : e));
    this.saveToStorage(STORAGE_KEYS.EDUCATION, this.education);
    this.notify();
  }

  public deleteEducation(id: string) {
    this.education = this.education.filter((e) => e.id !== id);
    this.saveToStorage(STORAGE_KEYS.EDUCATION, this.education);
    this.notify();
  }

  public toggleEducationFeatured(id: string) {
    this.education = this.education.map((e) => (e.id === id ? { ...e, featured: !e.featured } : e));
    this.saveToStorage(STORAGE_KEYS.EDUCATION, this.education);
    this.notify();
  }

  // Blogs
  public addBlog(item: BlogItem) {
    this.blogs.unshift(item);
    this.saveToStorage(STORAGE_KEYS.BLOGS, this.blogs);
    this.notify();
  }

  public updateBlog(id: string, updates: Partial<BlogItem>) {
    this.blogs = this.blogs.map((b) => (b.id === id ? { ...b, ...updates } : b));
    this.saveToStorage(STORAGE_KEYS.BLOGS, this.blogs);
    this.notify();
  }

  public deleteBlog(id: string) {
    this.blogs = this.blogs.filter((b) => b.id !== id);
    this.saveToStorage(STORAGE_KEYS.BLOGS, this.blogs);
    this.notify();
  }

  public toggleBlogFeatured(id: string) {
    this.blogs = this.blogs.map((b) => (b.id === id ? { ...b, featured: !b.featured } : b));
    this.saveToStorage(STORAGE_KEYS.BLOGS, this.blogs);
    this.notify();
  }

  // Reset to default
  public resetToDefaults() {
    this.settings = deepClone(INITIAL_SETTINGS);
    this.projects = deepClone(INITIAL_PROJECTS);
    this.experience = deepClone(INITIAL_EXPERIENCE);
    this.education = deepClone(INITIAL_EDUCATION);
    this.blogs = deepClone(INITIAL_BLOGS);

    this.saveToStorage(STORAGE_KEYS.SETTINGS, this.settings);
    this.saveToStorage(STORAGE_KEYS.PROJECTS, this.projects);
    this.saveToStorage(STORAGE_KEYS.EXPERIENCE, this.experience);
    this.saveToStorage(STORAGE_KEYS.EDUCATION, this.education);
    this.saveToStorage(STORAGE_KEYS.BLOGS, this.blogs);

    this.notify();
  }

  // Export / Import
  public exportPortfolioDataTS(): string {
    return `// Devarsh Vinod Portfolio & Content Architecture Database
// Automatically generated from CMS Studio

export interface ProjectItem {
  id: string;
  title: string;
  subtitle: string;
  category: string;
  year: string;
  description: string;
  metrics: string[];
  tags: string[];
  featured: boolean;
  codeSnippet?: string;
}

export interface ExperienceItem {
  id: string;
  role: string;
  company: string;
  location: string;
  period: string;
  description: string;
  bulletPoints: string[];
  featured: boolean;
  category: "work" | "competition";
}

export interface EducationItem {
  id: string;
  institution: string;
  program: string;
  period: string;
  grades: string;
  details: string[];
  featured: boolean;
}

export interface BlogItem {
  id: string;
  title: string;
  date: string;
  excerpt: string;
  content: string;
  tags: string[];
  featured: boolean;
  readTime?: string;
}

export interface SiteSettings {
  name: string;
  status: string;
  title: string;
  bio: string;
  location: string;
  email: string;
  github: string;
  linkedin: string;
  featuredProjectsLimit: number;
  featuredExperienceLimit: number;
  featuredBlogsLimit: number;
}

export const INITIAL_SETTINGS: SiteSettings = ${JSON.stringify(this.settings, null, 2)};

export const INITIAL_PROJECTS: ProjectItem[] = ${JSON.stringify(this.projects, null, 2)};

export const INITIAL_EXPERIENCE: ExperienceItem[] = ${JSON.stringify(this.experience, null, 2)};

export const INITIAL_EDUCATION: EducationItem[] = ${JSON.stringify(this.education, null, 2)};

export const INITIAL_BLOGS: BlogItem[] = ${JSON.stringify(this.blogs, null, 2)};
`;
  }

  public exportJSON(): string {
    return JSON.stringify(
      {
        settings: this.settings,
        projects: this.projects,
        experience: this.experience,
        education: this.education,
        blogs: this.blogs,
      },
      null,
      2
    );
  }

  public importJSON(jsonStr: string) {
    try {
      if (typeof jsonStr !== "string" || !jsonStr.trim()) {
        throw new Error("Payload is empty or not a valid JSON string");
      }

      const data = JSON.parse(jsonStr);
      if (!data || typeof data !== "object" || Array.isArray(data)) {
        throw new Error("Root JSON structure must be a non-null object");
      }

      // Guard against prototype pollution keys anywhere in the parsed JSON payload
      if (hasDangerousKeys(data)) {
        throw new Error("Unauthorized key detected in JSON payload");
      }

      // 1. Settings validation & sanitization
      if (data.settings && typeof data.settings === "object" && !Array.isArray(data.settings)) {
        this.settings = this.sanitizeSettings(data.settings as Partial<SiteSettings>, this.settings);
        this.saveToStorage(STORAGE_KEYS.SETTINGS, this.settings);
      }

      // 2. Projects validation
      if (Array.isArray(data.projects)) {
        const validProjects: ProjectItem[] = data.projects
          .filter((p: unknown) => p && typeof p === "object" && !Array.isArray(p))
          .map((p: Record<string, unknown>, idx: number) => ({
            id: typeof p.id === "string" && p.id.trim() ? p.id.trim() : `project-${idx + 1}`,
            title: typeof p.title === "string" && p.title.trim() ? p.title.trim() : "Untitled Project",
            subtitle: typeof p.subtitle === "string" ? p.subtitle.trim() : "",
            category: typeof p.category === "string" ? p.category.trim() : "Engineering",
            year: typeof p.year === "string" ? p.year.trim() : "2026",
            description: typeof p.description === "string" ? p.description.trim() : "",
            metrics: Array.isArray(p.metrics) ? p.metrics.filter((m): m is string => typeof m === "string") : [],
            tags: Array.isArray(p.tags) ? p.tags.filter((t): t is string => typeof t === "string") : [],
            featured: Boolean(p.featured),
            codeSnippet: typeof p.codeSnippet === "string" ? p.codeSnippet : undefined,
          }));

        if (validProjects.length > 0) {
          this.projects = validProjects;
          this.saveToStorage(STORAGE_KEYS.PROJECTS, this.projects);
        }
      }

      // 3. Experience validation
      if (Array.isArray(data.experience)) {
        const validExp: ExperienceItem[] = data.experience
          .filter((e: unknown) => e && typeof e === "object" && !Array.isArray(e))
          .map((e: Record<string, unknown>, idx: number) => ({
            id: typeof e.id === "string" && e.id.trim() ? e.id.trim() : `exp-${idx + 1}`,
            role: typeof e.role === "string" && e.role.trim() ? e.role.trim() : "Role",
            company: typeof e.company === "string" && e.company.trim() ? e.company.trim() : "Organisation",
            location: typeof e.location === "string" ? e.location.trim() : "London, UK",
            period: typeof e.period === "string" ? e.period.trim() : "",
            description: typeof e.description === "string" ? e.description.trim() : "",
            bulletPoints: Array.isArray(e.bulletPoints)
              ? e.bulletPoints.filter((b): b is string => typeof b === "string")
              : [],
            featured: Boolean(e.featured),
            category: e.category === "competition" ? "competition" : "work",
          }));

        if (validExp.length > 0) {
          this.experience = validExp;
          this.saveToStorage(STORAGE_KEYS.EXPERIENCE, this.experience);
        }
      }

      // 4. Education validation
      if (Array.isArray(data.education)) {
        const validEdu: EducationItem[] = data.education
          .filter((ed: unknown) => ed && typeof ed === "object" && !Array.isArray(ed))
          .map((ed: Record<string, unknown>, idx: number) => ({
            id: typeof ed.id === "string" && ed.id.trim() ? ed.id.trim() : `edu-${idx + 1}`,
            institution: typeof ed.institution === "string" ? ed.institution.trim() : "",
            program: typeof ed.program === "string" ? ed.program.trim() : "",
            period: typeof ed.period === "string" ? ed.period.trim() : "",
            grades: typeof ed.grades === "string" ? ed.grades.trim() : "",
            details: Array.isArray(ed.details) ? ed.details.filter((d): d is string => typeof d === "string") : [],
            featured: Boolean(ed.featured),
          }));

        if (validEdu.length > 0) {
          this.education = validEdu;
          this.saveToStorage(STORAGE_KEYS.EDUCATION, this.education);
        }
      }

      // 5. Blogs validation
      if (Array.isArray(data.blogs)) {
        const validBlogs: BlogItem[] = data.blogs
          .filter((b: unknown) => b && typeof b === "object" && !Array.isArray(b))
          .map((b: Record<string, unknown>, idx: number) => ({
            id: typeof b.id === "string" && b.id.trim() ? b.id.trim() : `blog-${idx + 1}`,
            title: typeof b.title === "string" && b.title.trim() ? b.title.trim() : "Untitled Dispatch",
            readTime: typeof b.readTime === "string" ? b.readTime.trim() : undefined,
            date: typeof b.date === "string" ? b.date.trim() : "2026",
            excerpt: typeof b.excerpt === "string" ? b.excerpt.trim() : "",
            content: typeof b.content === "string" ? b.content.trim() : "",
            tags: Array.isArray(b.tags) ? b.tags.filter((t): t is string => typeof t === "string") : [],
            featured: Boolean(b.featured),
          }));

        if (validBlogs.length > 0) {
          this.blogs = validBlogs;
          this.saveToStorage(STORAGE_KEYS.BLOGS, this.blogs);
        }
      }

      this.notify();
    } catch (e) {
      console.error("[CMS] Failed to import JSON:", e);
      throw e;
    }
  }
}

export const cms = CMSStore.getInstance();
