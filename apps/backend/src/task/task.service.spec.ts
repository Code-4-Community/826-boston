import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { TaskService } from './task.service';
import { CreateTaskDto } from './dtos/create-task.dto';
import { UpdateTaskDto } from './dtos/update-task.dto';
import { Task } from './task.entity';
import { TaskAttachment } from './task-attachment.entity';
import { AreaOfWork, TaskStatus } from './types';
import { User } from 'src/users/user.entity';
import { Omchai } from 'src/omchai/omchai.entity';
import { Anthology } from 'src/anthology/anthology.entity';
import { SortOrder, UploadedFileType } from 'src/shared/types';
import { AwsS3Service } from 'src/aws/aws-s3.service';

describe('TaskService', () => {
  let service: TaskService;
  let taskRepository: Repository<Task>;

  const mockTaskRepository = {
    find: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    remove: jest.fn(),
  };

  const mockAnthologyRepository = {
    findOne: jest.fn(),
  };

  const mockUserRepository = {
    findOne: jest.fn(),
  };

  const mockOmchaiRepository = {
    findOne: jest.fn(),
  };

  const mockTaskAttachmentRepository = {
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    remove: jest.fn(),
  };

  const mockAwsS3Service = {
    uploadFile: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TaskService,
        {
          provide: getRepositoryToken(Task),
          useValue: mockTaskRepository,
        },
        {
          provide: getRepositoryToken(Anthology),
          useValue: mockAnthologyRepository,
        },
        {
          provide: getRepositoryToken(User),
          useValue: mockUserRepository,
        },
        {
          provide: getRepositoryToken(Omchai),
          useValue: mockOmchaiRepository,
        },
        {
          provide: getRepositoryToken(TaskAttachment),
          useValue: mockTaskAttachmentRepository,
        },
        {
          provide: AwsS3Service,
          useValue: mockAwsS3Service,
        },
      ],
    }).compile();

    service = module.get<TaskService>(TaskService);
    taskRepository = module.get(getRepositoryToken(Task));
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findByAnthologyId', () => {
    const mockTask: Task = {
      id: 1,
      name: 'Draft Check-Point',
      areaOfWork: AreaOfWork.CHECKPOINT,
      status: TaskStatus.NOT_STARTED,
      timeFrame: new Date('2026-10-05'),
      dueBy: new Date('2026-10-10'),
      personInCharge: {
        id: 2,
        firstName: 'John',
        lastName: 'Doe',
        email: 'john@example.com',
      } as User,
      anthology: { id: 1 } as Anthology,
      attachments: [
        {
          id: 1,
          fileName: 'First_Draft.pdf',
          fileUrl: 'tasks/attachments/First_Draft.pdf',
        } as TaskAttachment,
      ],
      subtasks: [],
      createdAt: new Date('2026-10-01'),
      updatedAt: new Date('2026-10-01'),
    };

    it('should throw NotFoundException if anthology not found', async () => {
      mockAnthologyRepository.findOne.mockResolvedValue(null);

      await expect(
        service.findByAnthologyId(999, SortOrder.ASC),
      ).rejects.toThrow(NotFoundException);
    });

    it('should return filtered tasks with person in charge and attachments', async () => {
      mockAnthologyRepository.findOne.mockResolvedValue({ id: 1 });
      mockTaskRepository.find.mockResolvedValue([mockTask]);

      const result = await service.findByAnthologyId(
        1,
        SortOrder.DESC,
        TaskStatus.NOT_STARTED,
        AreaOfWork.CHECKPOINT,
        2,
      );

      expect(taskRepository.find).toHaveBeenCalledWith({
        where: {
          anthology: { id: 1 },
          status: TaskStatus.NOT_STARTED,
          areaOfWork: AreaOfWork.CHECKPOINT,
          personInCharge: { id: 2 },
        },
        relations: ['personInCharge', 'attachments', 'parentTask', 'subtasks'],
        order: { dueBy: SortOrder.DESC },
      });
      expect(result).toEqual([
        {
          ...mockTask,
          anthology: undefined,
          parentTask: null,
          personInCharge: { id: 2, firstName: 'John', lastName: 'Doe' },
          attachments: [
            {
              id: 1,
              fileName: 'First_Draft.pdf',
              fileUrl: 'tasks/attachments/First_Draft.pdf',
            },
          ],
        },
      ]);
    });

    it('should return the parent task and sub-tasks as id, name and status', async () => {
      const parent = {
        id: 10,
        name: 'Author Approval',
        status: TaskStatus.IN_PROGRESS,
        note: 'should not be exposed',
      } as Task;
      const subtaskB = {
        id: 12,
        name: 'Sign Form',
        status: TaskStatus.COMPLETE,
      };
      const subtaskA = {
        id: 11,
        name: 'Send Form',
        status: TaskStatus.NOT_STARTED,
      };
      mockAnthologyRepository.findOne.mockResolvedValue({ id: 1 });
      mockTaskRepository.find.mockResolvedValue([
        { ...mockTask, parentTask: parent, subtasks: [subtaskB, subtaskA] },
      ]);

      const [result] = await service.findByAnthologyId(1, SortOrder.ASC);

      expect(result.parentTask).toEqual({
        id: 10,
        name: 'Author Approval',
        status: TaskStatus.IN_PROGRESS,
      });
      expect(result.subtasks).toEqual([
        { id: 11, name: 'Send Form', status: TaskStatus.NOT_STARTED },
        { id: 12, name: 'Sign Form', status: TaskStatus.COMPLETE },
      ]);
    });
  });

  describe('create', () => {
    const mockAnthology = { id: 1 } as Anthology;
    const mockUser = {
      id: 2,
      firstName: 'John',
      lastName: 'Doe',
      email: 'john@example.com',
    } as User;
    const createTaskDto: CreateTaskDto = {
      name: 'Draft Check-Point',
      areaOfWork: AreaOfWork.CHECKPOINT,
      personInChargeId: 2,
      timeFrame: new Date('2026-10-05'),
      dueBy: new Date('2026-10-10'),
    };
    const savedTask = {
      id: 1,
      name: 'Draft Check-Point',
      areaOfWork: AreaOfWork.CHECKPOINT,
      status: TaskStatus.NOT_STARTED,
      anthology: mockAnthology,
      personInCharge: mockUser,
      createdAt: new Date('2026-10-01'),
      updatedAt: new Date('2026-10-01'),
    } as Task;

    it('should throw NotFoundException if anthology not found', async () => {
      mockAnthologyRepository.findOne.mockResolvedValue(null);

      await expect(service.create(999, createTaskDto)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw BadRequestException if person in charge not found', async () => {
      mockAnthologyRepository.findOne.mockResolvedValue(mockAnthology);
      mockUserRepository.findOne.mockResolvedValue(null);

      await expect(service.create(1, createTaskDto)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw BadRequestException if person in charge is not on the OMCHAI for this anthology', async () => {
      mockAnthologyRepository.findOne.mockResolvedValue(mockAnthology);
      mockUserRepository.findOne.mockResolvedValue(mockUser);
      mockOmchaiRepository.findOne.mockResolvedValue(null);

      await expect(service.create(1, createTaskDto)).rejects.toThrow(
        BadRequestException,
      );
      expect(mockOmchaiRepository.findOne).toHaveBeenCalledWith({
        where: { user: { id: 2 }, anthology: { id: 1 } },
      });
      expect(mockTaskRepository.save).not.toHaveBeenCalled();
    });

    it('should throw BadRequestException if due date is before time frame', async () => {
      mockAnthologyRepository.findOne.mockResolvedValue(mockAnthology);
      mockUserRepository.findOne.mockResolvedValue(mockUser);

      await expect(
        service.create(1, { ...createTaskDto, dueBy: new Date('2026-10-01') }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should successfully create a task', async () => {
      mockAnthologyRepository.findOne.mockResolvedValue(mockAnthology);
      mockUserRepository.findOne.mockResolvedValue(mockUser);
      mockOmchaiRepository.findOne.mockResolvedValue({ id: 1 } as Omchai);
      mockTaskRepository.create.mockReturnValue(savedTask);
      mockTaskRepository.save.mockResolvedValue(savedTask);

      const result = await service.create(1, createTaskDto);

      expect(taskRepository.create).toHaveBeenCalledWith({
        ...createTaskDto,
        anthology: mockAnthology,
        personInCharge: mockUser,
      });
      expect(result).toEqual({
        id: 1,
        name: 'Draft Check-Point',
        areaOfWork: AreaOfWork.CHECKPOINT,
        status: TaskStatus.NOT_STARTED,
        createdAt: new Date('2026-10-01'),
        updatedAt: new Date('2026-10-01'),
        personInCharge: { id: 2, firstName: 'John', lastName: 'Doe' },
        attachments: [],
        parentTask: null,
        subtasks: [],
      });
    });

    it('should successfully create a task without a person in charge', async () => {
      const unassignedTask = { ...savedTask, personInCharge: undefined };
      mockAnthologyRepository.findOne.mockResolvedValue(mockAnthology);
      mockTaskRepository.create.mockReturnValue(unassignedTask);
      mockTaskRepository.save.mockResolvedValue(unassignedTask);

      const result = await service.create(1, {
        name: 'Draft Check-Point',
        timeFrame: new Date('2026-10-05'),
        dueBy: new Date('2026-10-10'),
      });

      expect(taskRepository.create).toHaveBeenCalledWith({
        name: 'Draft Check-Point',
        timeFrame: new Date('2026-10-05'),
        dueBy: new Date('2026-10-10'),
        anthology: mockAnthology,
        personInCharge: undefined,
      });
      expect(mockOmchaiRepository.findOne).not.toHaveBeenCalled();
      expect(result).toEqual({
        id: 1,
        name: 'Draft Check-Point',
        areaOfWork: AreaOfWork.CHECKPOINT,
        status: TaskStatus.NOT_STARTED,
        createdAt: new Date('2026-10-01'),
        updatedAt: new Date('2026-10-01'),
        personInCharge: null,
        attachments: [],
        parentTask: null,
        subtasks: [],
      });
    });

    describe('parent task', () => {
      const parent = {
        id: 10,
        name: 'Author Approval',
        status: TaskStatus.IN_PROGRESS,
        anthology: { id: 1 },
        parentTask: null,
      } as Task;
      const subtaskDto: CreateTaskDto = {
        name: 'Send Form',
        timeFrame: new Date('2026-10-05'),
        dueBy: new Date('2026-10-10'),
      };

      beforeEach(() => {
        mockAnthologyRepository.findOne.mockResolvedValue(mockAnthology);
        mockTaskRepository.create.mockImplementation((task) => task);
        mockTaskRepository.save.mockImplementation(async (task) => ({
          id: 20,
          status: TaskStatus.NOT_STARTED,
          createdAt: new Date('2026-10-01'),
          updatedAt: new Date('2026-10-01'),
          ...task,
        }));
      });

      it('should create a sub-task under a task in the same anthology', async () => {
        mockTaskRepository.findOne.mockResolvedValue(parent);

        const result = await service.create(1, {
          ...subtaskDto,
          parentTaskId: 10,
        });

        expect(taskRepository.create).toHaveBeenCalledWith({
          ...subtaskDto,
          anthology: mockAnthology,
          personInCharge: undefined,
          parentTask: parent,
        });
        expect(result.parentTask).toEqual({
          id: 10,
          name: 'Author Approval',
          status: TaskStatus.IN_PROGRESS,
        });
      });

      it('should throw BadRequestException if the parent task does not exist', async () => {
        mockTaskRepository.findOne.mockResolvedValue(null);

        await expect(
          service.create(1, { ...subtaskDto, parentTaskId: 999 }),
        ).rejects.toThrow(BadRequestException);
        expect(taskRepository.save).not.toHaveBeenCalled();
      });

      it('should throw BadRequestException if the parent task is in another anthology', async () => {
        mockTaskRepository.findOne.mockResolvedValue({
          ...parent,
          anthology: { id: 2 },
        });

        await expect(
          service.create(1, { ...subtaskDto, parentTaskId: 10 }),
        ).rejects.toThrow(BadRequestException);
        expect(taskRepository.save).not.toHaveBeenCalled();
      });

      it('should not look up a parent when parentTaskId is omitted or null', async () => {
        const omitted = await service.create(1, subtaskDto);
        const nulled = await service.create(1, {
          ...subtaskDto,
          parentTaskId: null,
        });

        expect(taskRepository.findOne).not.toHaveBeenCalled();
        expect(omitted.parentTask).toBeNull();
        expect(nulled.parentTask).toBeNull();
      });
    });
  });

  describe('update', () => {
    const existingTask = {
      id: 1,
      name: 'Draft Check-Point',
      status: TaskStatus.NOT_STARTED,
      timeFrame: new Date('2026-10-05'),
      dueBy: new Date('2026-10-10'),
      anthology: { id: 1 } as Anthology,
      personInCharge: {
        id: 2,
        firstName: 'John',
        lastName: 'Doe',
        email: 'john@example.com',
      } as User,
      attachments: [],
      subtasks: [],
      createdAt: new Date('2026-10-01'),
      updatedAt: new Date('2026-10-01'),
    } as Task;

    it('should throw NotFoundException if task not found in this anthology', async () => {
      mockTaskRepository.findOne.mockResolvedValue(null);

      await expect(service.update(1, 999, {})).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should unassign the person in charge if personInChargeId is null', async () => {
      mockTaskRepository.findOne.mockResolvedValue({ ...existingTask });
      mockTaskRepository.save.mockImplementation(async (task) => task);

      const result = await service.update(1, 1, {
        personInChargeId: null,
      } as unknown as UpdateTaskDto);

      expect(result.personInCharge).toBeNull();
    });

    it('should throw BadRequestException if person in charge not found', async () => {
      mockTaskRepository.findOne.mockResolvedValue({ ...existingTask });
      mockUserRepository.findOne.mockResolvedValue(null);

      await expect(
        service.update(1, 1, { personInChargeId: 999 }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if person in charge is not on the OMCHAI for this anthology', async () => {
      mockTaskRepository.findOne.mockResolvedValue({ ...existingTask });
      mockUserRepository.findOne.mockResolvedValue({ id: 3 } as User);
      mockOmchaiRepository.findOne.mockResolvedValue(null);

      await expect(
        service.update(1, 1, { personInChargeId: 3 }),
      ).rejects.toThrow(BadRequestException);
      expect(mockOmchaiRepository.findOne).toHaveBeenCalledWith({
        where: { user: { id: 3 }, anthology: { id: 1 } },
      });
      expect(mockTaskRepository.save).not.toHaveBeenCalled();
    });

    it('should keep a person in charge who has left the OMCHAI while other fields change', async () => {
      mockTaskRepository.findOne.mockResolvedValue({ ...existingTask });
      mockOmchaiRepository.findOne.mockResolvedValue(null);
      mockTaskRepository.save.mockImplementation(async (task) => task);

      const result = await service.update(1, 1, {
        status: TaskStatus.IN_PROGRESS,
        personInChargeId: 2,
      });

      expect(mockOmchaiRepository.findOne).not.toHaveBeenCalled();
      expect(result.status).toBe(TaskStatus.IN_PROGRESS);
      expect(result.personInCharge).toEqual({
        id: 2,
        firstName: 'John',
        lastName: 'Doe',
      });
    });

    it('should throw BadRequestException if due date is before time frame', async () => {
      mockTaskRepository.findOne.mockResolvedValue({ ...existingTask });

      await expect(
        service.update(1, 1, {
          timeFrame: new Date('2026-10-12'),
          dueBy: new Date('2026-10-11'),
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if new due date is before saved time frame', async () => {
      mockTaskRepository.findOne.mockResolvedValue({ ...existingTask });

      await expect(
        service.update(1, 1, { dueBy: new Date('2026-10-01') }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if new time frame is after saved due date', async () => {
      mockTaskRepository.findOne.mockResolvedValue({ ...existingTask });

      await expect(
        service.update(1, 1, { timeFrame: new Date('2026-10-12') }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should successfully update a task', async () => {
      mockTaskRepository.findOne.mockResolvedValue({ ...existingTask });
      mockUserRepository.findOne.mockResolvedValue({
        id: 3,
        firstName: 'Jane',
        lastName: 'Smith',
      } as User);
      mockOmchaiRepository.findOne.mockResolvedValue({ id: 1 } as Omchai);
      mockTaskRepository.save.mockImplementation(async (task) => task);

      const result = await service.update(1, 1, {
        status: TaskStatus.COMPLETE,
        personInChargeId: 3,
      });

      expect(result).toEqual({
        id: 1,
        name: 'Draft Check-Point',
        status: TaskStatus.COMPLETE,
        timeFrame: new Date('2026-10-05'),
        dueBy: new Date('2026-10-10'),
        createdAt: new Date('2026-10-01'),
        updatedAt: new Date('2026-10-01'),
        personInCharge: { id: 3, firstName: 'Jane', lastName: 'Smith' },
        attachments: [],
        parentTask: null,
        subtasks: [],
      });
    });

    describe('parent task', () => {
      const makeTask = (
        id: number,
        anthologyId: number,
        parentId: number | null = null,
      ) =>
        ({
          id,
          name: `Task ${id}`,
          status: TaskStatus.NOT_STARTED,
          timeFrame: new Date('2026-10-05'),
          dueBy: new Date('2026-10-10'),
          anthology: { id: anthologyId },
          parentTask: parentId ? { id: parentId } : null,
          createdAt: new Date('2026-10-01'),
          updatedAt: new Date('2026-10-01'),
        } as unknown as Task);

      // Task 1 is the one being edited. Tasks 3 and 4 are its sub-task and
      // its sub-task's sub-task. Task 5 is in another anthology, and tasks 7
      // and 8 already point at each other (bad data, unrelated to task 1).
      let tasks: Record<number, Task>;

      const expectBadRequest = async (
        dto: UpdateTaskDto,
        message: string,
        taskId = 1,
      ) => {
        const error = await service.update(1, taskId, dto).catch((e) => e);

        expect(error).toBeInstanceOf(BadRequestException);
        expect(error.message).toBe(message);
        expect(taskRepository.save).not.toHaveBeenCalled();
      };

      beforeEach(() => {
        tasks = {
          1: makeTask(1, 1),
          2: makeTask(2, 1),
          3: makeTask(3, 1, 1),
          4: makeTask(4, 1, 3),
          5: makeTask(5, 2),
          6: makeTask(6, 1),
          7: makeTask(7, 1, 8),
          8: makeTask(8, 1, 7),
        };
        let lookups = 0;
        mockTaskRepository.findOne.mockImplementation(async ({ where }) => {
          // A cycle walk that never ends would hang jest, so fail instead
          if (++lookups > 50) {
            throw new Error('Too many task lookups, is the walk looping?');
          }
          const task = tasks[where.id];
          const wrongAnthology =
            where.anthology && task?.anthology.id !== where.anthology.id;
          return task && !wrongAnthology ? { ...task } : null;
        });
        mockTaskRepository.save.mockImplementation(async (task) => task);
      });

      it('should put a task under another task in the same anthology', async () => {
        const result = await service.update(1, 1, { parentTaskId: 2 });

        expect(result.parentTask).toEqual({
          id: 2,
          name: 'Task 2',
          status: TaskStatus.NOT_STARTED,
        });
        expect(taskRepository.save).toHaveBeenCalledWith(
          expect.objectContaining({
            id: 1,
            parentTask: expect.objectContaining({ id: 2 }),
          }),
        );
      });

      it('should move a sub-task to a different task', async () => {
        tasks[1].parentTask = tasks[2];

        const result = await service.update(1, 1, { parentTaskId: 6 });

        expect(result.parentTask?.id).toBe(6);
      });

      it('should move a sub-task up to the task above its parent', async () => {
        const result = await service.update(1, 4, { parentTaskId: 1 });

        expect(result.parentTask?.id).toBe(1);
      });

      it('should remove the parent when parentTaskId is null', async () => {
        tasks[1].parentTask = tasks[2];

        const result = await service.update(1, 1, { parentTaskId: null });

        expect(result.parentTask).toBeNull();
        expect(taskRepository.save).toHaveBeenCalledWith(
          expect.objectContaining({ id: 1, parentTask: null }),
        );
      });

      it('should leave the parent alone when parentTaskId is omitted', async () => {
        tasks[1].parentTask = tasks[2];

        const result = await service.update(1, 1, { name: 'Renamed' });

        expect(result.parentTask?.id).toBe(2);
        // Only the task itself was loaded, no parent lookup or cycle check
        expect(taskRepository.findOne).toHaveBeenCalledTimes(1);
      });

      it('should throw BadRequestException if the parent task does not exist', async () => {
        await expectBadRequest(
          { parentTaskId: 999 },
          'Task with ID 999 not found',
        );
      });

      it('should throw BadRequestException if the parent task is in another anthology', async () => {
        await expectBadRequest(
          { parentTaskId: 5 },
          'A sub-task must be in the same publication as its task',
        );
      });

      it('should throw BadRequestException if a task is made its own sub-task', async () => {
        await expectBadRequest(
          { parentTaskId: 1 },
          'A task cannot be its own sub-task, directly or further down',
        );
      });

      it('should throw BadRequestException if a task is put under its own sub-task', async () => {
        await expectBadRequest(
          { parentTaskId: 3 },
          'A task cannot be its own sub-task, directly or further down',
        );
      });

      it('should throw BadRequestException if a task is put under a deeper sub-task', async () => {
        await expectBadRequest(
          { parentTaskId: 4 },
          'A task cannot be its own sub-task, directly or further down',
        );
      });

      it('should not loop forever if existing data already contains a cycle', async () => {
        const result = await service.update(1, 1, { parentTaskId: 7 });

        expect(result.parentTask?.id).toBe(7);
      });
    });
  });

  describe('remove', () => {
    const existingTask = {
      id: 1,
      name: 'Draft Check-Point',
      status: TaskStatus.NOT_STARTED,
      anthology: { id: 1 } as Anthology,
      createdAt: new Date('2026-10-01'),
      updatedAt: new Date('2026-10-01'),
    } as Task;

    it('should throw NotFoundException if task not found in this anthology', async () => {
      mockTaskRepository.findOne.mockResolvedValue(null);

      await expect(service.remove(1, 999)).rejects.toThrow(NotFoundException);
    });

    it('should successfully delete a task', async () => {
      mockTaskRepository.findOne.mockResolvedValue(existingTask);
      mockTaskRepository.remove.mockResolvedValue(existingTask);

      await service.remove(1, 1);

      expect(taskRepository.remove).toHaveBeenCalledWith(existingTask);
    });
  });

  describe('uploadAttachment', () => {
    const existingAttachment = {
      id: 1,
      fileName: 'Outline.docx',
      fileUrl: 'https://s3.example.com/outline.docx',
    } as TaskAttachment;

    const existingTask = {
      id: 1,
      name: 'Draft Check-Point',
      status: TaskStatus.NOT_STARTED,
      anthology: { id: 1 } as Anthology,
      personInCharge: null,
      createdAt: new Date('2026-10-01'),
      updatedAt: new Date('2026-10-01'),
    } as Task;

    const file: UploadedFileType = {
      fieldname: 'file',
      originalname: 'First_Draft.pdf',
      encoding: '7bit',
      mimetype: 'application/pdf',
      buffer: Buffer.from('file contents'),
      size: 13,
    };

    const fileUrl = 'https://s3.example.com/first-draft.pdf';

    it('should throw NotFoundException if task not found in this anthology', async () => {
      mockTaskRepository.findOne.mockResolvedValue(null);

      await expect(service.uploadAttachment(1, 999, file)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should successfully upload an attachment and return the task with all attachments', async () => {
      mockTaskRepository.findOne.mockResolvedValue({
        ...existingTask,
        attachments: [existingAttachment],
      });
      mockAwsS3Service.uploadFile.mockResolvedValue(fileUrl);
      mockTaskAttachmentRepository.create.mockImplementation((data) => ({
        id: 2,
        ...data,
      }));
      mockTaskAttachmentRepository.save.mockImplementation(
        async (attachment) => attachment,
      );

      const result = await service.uploadAttachment(1, 1, file);

      expect(result.attachments).toEqual([
        {
          id: 1,
          fileName: 'Outline.docx',
          fileUrl: existingAttachment.fileUrl,
        },
        { id: 2, fileName: 'First_Draft.pdf', fileUrl },
      ]);
    });
  });

  describe('removeAttachment', () => {
    const existingAttachment = {
      id: 1,
      fileName: 'First_Draft.pdf',
      fileUrl: 'https://s3.example.com/first-draft.pdf',
    } as TaskAttachment;

    it('should throw NotFoundException if attachment not found for this task in this anthology', async () => {
      mockTaskAttachmentRepository.findOne.mockResolvedValue(null);

      await expect(service.removeAttachment(1, 1, 999)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should successfully delete an attachment', async () => {
      mockTaskAttachmentRepository.findOne.mockResolvedValue(
        existingAttachment,
      );
      mockTaskAttachmentRepository.remove.mockResolvedValue(existingAttachment);

      await service.removeAttachment(1, 1, 1);

      expect(mockTaskAttachmentRepository.remove).toHaveBeenCalledWith(
        existingAttachment,
      );
    });
  });
});
