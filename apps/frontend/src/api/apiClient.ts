import axios, { type AxiosInstance } from 'axios';
import { fetchAuthSession } from 'aws-amplify/auth';
import {
  Anthology,
  AnthologyInventory,
  Author,
  CreateAnthologyDto,
  CreateBatchOmchaiAssignmentsDto,
  CreateOmchaiDto,
  EditRound,
  Inventory,
  OmchaiEntry,
  ProductionInfo,
  Story,
  StoryDraft,
  SubmissionRound,
  Task,
  TaskBody,
  AnthologyStatus,
} from '../types';
import User from './dtos/user.dto';
import Role from './dtos/role';

/** Allows explicitly clearing a field by sending `null` instead of omitting it. */
type Nullable<T> = { [K in keyof T]?: T[K] | null };

export interface FilterSortAnthologyBody {
  pubDateRange?: { start: string; end: string };
  pubLevels?: string[];
  programs?: string[];
  genres?: string[];
  themes?: string[];
  search?: string;
  /** Requires a logged-in user; the backend returns 401 otherwise. */
  staffIds?: number[];
  /** Publications with at least one copy at any of these inventory locations. */
  locationIds?: number[];
  sortBy?: string;
  /** Only Library-eligible publications, even for logged-in staff. */
  library?: boolean;
}

export interface TrackerAnthologyBody {
  status?: AnthologyStatus;
}

/** Options for public reads; `library` applies the public Library rule. */
export interface LibraryOptions {
  library?: boolean;
}

const libraryQuery = ({ library }: LibraryOptions = {}) =>
  library ? '?library=true' : '';

export interface StoryDocumentRow {
  storyId: number;
  storyDraftId: number | null;
  authorId: number;
  consent: boolean;
  firstName: string;
  lastName: string;
  grade: number | null;
  nameInBook: string | null;
  description: string | null;
  docLink: string | null;
}

export interface PaginatedStoryDocuments {
  data: StoryDocumentRow[];
  total: number;
  page: number;
}

export type DocumentCheckpoint =
  | 'draft1'
  | 'draft2'
  | 'draft3'
  | 'consent'
  | 'authorApproval'
  | 'copyedit'
  | 'proofread';

export interface StoryDocumentsFilters {
  grades: number[];
  checkpoints: DocumentCheckpoint[];
  // Only stories whose draft has this inManuscript value
  inManuscript?: boolean;
}

const defaultBaseUrl =
  import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3000';

/** Backend returns camelCase (`photoUrl`, `shopifyUrl`); UI expects the snake_case
 *  variants in several places, so both keys are populated on the returned object. */
function normalizeAnthology(raw: unknown): Anthology {
  if (!raw || typeof raw !== 'object') {
    return raw as Anthology;
  }
  const o = raw as Record<string, unknown>;
  const photoUrl =
    (typeof o.photo_url === 'string' ? o.photo_url : undefined) ??
    (typeof o.photoUrl === 'string' ? o.photoUrl : undefined);
  const shopifyUrl =
    (typeof o.shopify_url === 'string' ? o.shopify_url : undefined) ??
    (typeof o.shopifyUrl === 'string' ? o.shopifyUrl : undefined);
  return {
    ...(o as unknown as Anthology),
    photo_url: photoUrl,
    photoUrl: photoUrl,
    shopify_url: shopifyUrl,
    shopifyUrl: shopifyUrl,
  };
}

function normalizeAnthologies(raw: unknown): Anthology[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(normalizeAnthology);
}

export class ApiClient {
  private axiosInstance: AxiosInstance;

  constructor() {
    this.axiosInstance = axios.create({ baseURL: defaultBaseUrl });
  }

  public async getMe(): Promise<User> {
    return this.get('/api/auth/me') as Promise<User>;
  }

  public async getUsers(): Promise<User[]> {
    return this.get('/api/users') as Promise<User[]>;
  }

  public async getHello(): Promise<string> {
    return this.get('/api') as Promise<string>;
  }

  public async getAnthologies(
    options: LibraryOptions = {},
  ): Promise<Anthology[]> {
    const data = await this.get(`/api/anthologies${libraryQuery(options)}`);
    return normalizeAnthologies(data);
  }

  /** Every inventory location, regardless of what it holds. */
  public async getInventories(): Promise<Inventory[]> {
    return this.get('/api/inventory') as Promise<Inventory[]>;
  }

  public async getAnthology(
    id: string | number,
    options: LibraryOptions = {},
  ): Promise<Anthology> {
    const data = await this.get(
      `/api/anthologies/${id}${libraryQuery(options)}`,
    );
    return normalizeAnthology(data);
  }

  /**
   * Every inventory location and the copies it holds of this anthology.
   * Locations holding no copies are included, with `numCopies: 0`.
   */
  public async getAnthologyInventory(
    id: string | number,
    options: LibraryOptions = {},
  ): Promise<AnthologyInventory> {
    return this.get(
      `/api/anthologies/${id}/inventory${libraryQuery(options)}`,
    ) as Promise<AnthologyInventory>;
  }

  /** Production metadata for an anthology. Resolves to null when none exists. */
  public async getProductionInfo(
    anthologyId: string | number,
  ): Promise<ProductionInfo | null> {
    return this.get(`/api/production-info/${anthologyId}`).then(
      (data) => data as ProductionInfo,
      () => null,
    );
  }

  public async getTasks(anthologyId: string | number): Promise<Task[]> {
    return this.get(`/api/anthologies/${anthologyId}/tasks`) as Promise<Task[]>;
  }

  public async createTask(
    anthologyId: number,
    body: TaskBody & Required<Pick<TaskBody, 'name' | 'timeFrame' | 'dueBy'>>,
  ): Promise<Task> {
    return this.post(
      `/api/anthologies/${anthologyId}/tasks`,
      body,
    ) as Promise<Task>;
  }

  public async updateTask(
    anthologyId: number,
    taskId: number,
    body: TaskBody,
  ): Promise<Task> {
    return this.patch(
      `/api/anthologies/${anthologyId}/tasks/${taskId}`,
      body,
    ) as Promise<Task>;
  }

  public async deleteTask(anthologyId: number, taskId: number): Promise<void> {
    await this.delete(`/api/anthologies/${anthologyId}/tasks/${taskId}`);
  }

  /** Resolves to the task with the new file added to its attachments. */
  public async uploadTaskAttachment(
    anthologyId: number,
    taskId: number,
    file: File,
  ): Promise<Task> {
    return this.uploadFile(
      'post',
      `/api/anthologies/${anthologyId}/tasks/${taskId}/attachments`,
      file,
    ) as Promise<Task>;
  }

  public async getStoriesByAnthology(
    anthologyId: string | number,
    options: LibraryOptions = {},
  ): Promise<Story[]> {
    return this.get(
      `/api/stories/anthology/${anthologyId}${libraryQuery(options)}`,
    ) as Promise<Story[]>;
  }

  public async getStoryDocuments(
    anthologyId: string | number,
    page = 1,
    limit = 10,
    filters?: Partial<StoryDocumentsFilters>,
  ): Promise<PaginatedStoryDocuments> {
    const params = new URLSearchParams({
      page: String(page),
      limit: String(limit),
    });
    if (filters?.grades?.length) {
      params.set('grades', filters.grades.join(','));
    }
    if (filters?.checkpoints?.length) {
      params.set('checkpoints', filters.checkpoints.join(','));
    }
    if (filters?.inManuscript !== undefined) {
      params.set('inManuscript', String(filters.inManuscript));
    }
    return this.get(
      `/api/stories/anthology/${anthologyId}/documents?${params.toString()}`,
    ) as Promise<PaginatedStoryDocuments>;
  }

  public async filterSortAnthologies(
    body: FilterSortAnthologyBody,
  ): Promise<Anthology[]> {
    const data = await this.post('/api/anthologies/filter-sort', body);
    return normalizeAnthologies(data);
  }

  public async getTrackerAnthologies(
    body: TrackerAnthologyBody,
  ): Promise<Anthology[]> {
    const data = await this.post('/api/anthologies/tracker', body);
    return normalizeAnthologies(data);
  }

  public async getAuthors(): Promise<Author[]> {
    return this.get('/api/author') as Promise<Author[]>;
  }

  public async createAuthor(body: {
    name: string;
    nameInBook?: string;
    classPeriod?: string;
    grade?: number;
  }): Promise<Author> {
    return this.post('/api/author', body) as Promise<Author>;
  }

  public async createProductionInfo(
    body: Nullable<Omit<ProductionInfo, 'id'>> & { anthology_id: number },
  ): Promise<ProductionInfo> {
    return this.post('/api/production-info', body) as Promise<ProductionInfo>;
  }

  public async updateProductionInfo(
    id: number,
    body: Nullable<Omit<ProductionInfo, 'id'>>,
  ): Promise<ProductionInfo> {
    return this.put(
      `/api/production-info/${id}`,
      body,
    ) as Promise<ProductionInfo>;
  }

  public async updateAnthology(
    id: number,
    body: Nullable<Record<string, unknown>>,
  ): Promise<Anthology> {
    const data = await this.patch(`/api/anthologies/${id}`, body);
    return normalizeAnthology(data);
  }

  public async getStoryDrafts(anthologyId: number, inManuscript?: boolean) {
    const query =
      inManuscript === undefined ? '' : `?inManuscript=${inManuscript}`;
    return this.get(
      `/api/stories/anthology/${anthologyId}/story-drafts${query}`,
    ) as Promise<StoryDraft[]>;
  }

  public async createStoryDraft(body: {
    authorId: number;
    anthologyId: number;
    docLink: string;
  }): Promise<{ message: string }> {
    // NOTE: create story before story draft because story draft
    // only keeps track of progress and story is main entity
    const story = (await this.post(
      `/api/stories/anthology/${body.anthologyId}`,
      {
        title: 'Untitled Story',
        anthologyId: body.anthologyId,
        authorId: body.authorId,
        description: '',
      },
    )) as Story;

    return this.post('/api/story-drafts', {
      ...body,
      storyId: story.id,
    }) as Promise<{
      message: string;
    }>;
  }

  public async updateAuthor(
    authorId: number,
    body: {
      name?: string;
      nameInBook?: string;
      classPeriod?: string;
      bio?: string;
      /** null clears the stored grade. */
      grade?: number | null;
    },
    /** Draft the edit is made from; the API checks edit rights on its publication. */
    storyDraftId: number,
  ): Promise<Author> {
    return this.put(
      `/api/author/${authorId}?storyDraftId=${storyDraftId}`,
      body,
    ) as Promise<Author>;
  }

  public async updateStoryDraft(
    storyDraftId: number,
    body: {
      docLink?: string;
      submissionRound?: SubmissionRound;
      studentConsent?: boolean;
      inManuscript?: boolean;
      editRound?: EditRound;
      proofread?: boolean;
      notes?: string[];
      checkpoints?: Record<string, boolean>;
    },
  ): Promise<{ message: string }> {
    return this.patch(`/api/story-drafts/${storyDraftId}`, body) as Promise<{
      message: string;
    }>;
  }

  public async deleteStory(storyId: number): Promise<Story> {
    return this.delete(`/api/stories/${storyId}`) as Promise<Story>;
  }

  public async getOmchaiByAnthology(
    anthologyId: number,
  ): Promise<OmchaiEntry[]> {
    return this.get(`/api/omchai/anthology/${anthologyId}`) as Promise<
      OmchaiEntry[]
    >;
  }

  public async getOmchaiByUser(userId: number): Promise<OmchaiEntry[]> {
    return this.get(`/api/omchai/user/${userId}`) as Promise<OmchaiEntry[]>;
  }

  public async createOmchaiAssignment(
    body: CreateOmchaiDto,
  ): Promise<OmchaiEntry> {
    return this.post('/api/omchai', body) as Promise<OmchaiEntry>;
  }

  public async deleteOmchaiAssignment(id: number): Promise<OmchaiEntry> {
    return this.delete(`/api/omchai/${id}`) as Promise<OmchaiEntry>;
  }

  public async uploadAnthologyCoverImage(
    anthologyId: number,
    file: File,
  ): Promise<Anthology> {
    return normalizeAnthology(
      await this.uploadFile(
        'patch',
        `/api/anthologies/${anthologyId}/cover-image`,
        file,
      ),
    );
  }

  private async getAuthHeaders(): Promise<Record<string, string>> {
    try {
      const session = await fetchAuthSession();
      const token = session.tokens?.idToken?.toString();

      return token ? { Authorization: `Bearer ${token}` } : {};
    } catch {
      return {};
    }
  }

  private async uploadFile(
    method: 'post' | 'patch',
    path: string,
    file: File,
  ): Promise<unknown> {
    const formData = new FormData();
    formData.append('file', file);
    const headers = await this.getAuthHeaders();
    return this.axiosInstance[method](path, formData, {
      headers: { ...headers, 'Content-Type': 'multipart/form-data' },
    }).then((response) => response.data);
  }

  private async get(path: string): Promise<unknown> {
    const headers = await this.getAuthHeaders();
    return this.axiosInstance
      .get(path, { headers })
      .then((response) => response.data);
  }

  private async post(path: string, body: unknown): Promise<unknown> {
    const headers = await this.getAuthHeaders();
    return this.axiosInstance
      .post(path, body, { headers })
      .then((response) => response.data);
  }

  private async put(path: string, body: unknown): Promise<unknown> {
    const headers = await this.getAuthHeaders();
    return this.axiosInstance
      .put(path, body, { headers })
      .then((response) => response.data);
  }

  private async patch(path: string, body: unknown): Promise<unknown> {
    const headers = await this.getAuthHeaders();
    return this.axiosInstance
      .patch(path, body, { headers })
      .then((response) => response.data);
  }

  private async delete(path: string): Promise<unknown> {
    const headers = await this.getAuthHeaders();
    return this.axiosInstance
      .delete(path, { headers })
      .then((response) => response.data);
  }

  public async createUser(body: {
    firstName: string;
    lastName: string;
    email: string;
    role: Role;
    title: string;
  }): Promise<User> {
    console.log(body);
    return this.post('/api/auth/admin/users', body) as Promise<User>;
  }

  public async createAnthology(body: CreateAnthologyDto): Promise<Anthology> {
    return this.post('/api/anthologies', body) as Promise<Anthology>;
  }

  public async createBatchOmchaiAssignments(
    body: CreateBatchOmchaiAssignmentsDto,
  ): Promise<OmchaiEntry[]> {
    return this.post('/api/omchai/batch-assignments', body) as Promise<
      OmchaiEntry[]
    >;
  }
}

export default new ApiClient();
