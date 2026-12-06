import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Task } from './task.entity';
import { Repository } from 'typeorm';
import { Anthology } from 'src/anthology/anthology.entity';
import { SortOrder, UploadedFileType } from 'src/shared/types';
import { AreaOfWork, TaskStatus } from './types';
import { TaskResponseDto, TaskSummaryDto } from './dtos/task-response.dto';
import { CreateTaskDto } from './dtos/create-task.dto';
import { User } from 'src/users/user.entity';
import { Omchai } from 'src/omchai/omchai.entity';
import { UpdateTaskDto } from './dtos/update-task.dto';
import { AwsS3Service } from 'src/aws/aws-s3.service';
import { TaskAttachment } from './task-attachment.entity';
import { extname } from 'path';

@Injectable()
export class TaskService {
  constructor(
    @InjectRepository(Task)
    private taskRepository: Repository<Task>,
    @InjectRepository(TaskAttachment)
    private taskAttachmentRepository: Repository<TaskAttachment>,
    @InjectRepository(Anthology)
    private anthologyRepository: Repository<Anthology>,
    @InjectRepository(User)
    private userRepository: Repository<User>,
    @InjectRepository(Omchai)
    private omchaiRepository: Repository<Omchai>,
    private readonly s3Service: AwsS3Service,
  ) {}

  async findByAnthologyId(
    anthologyId: number,
    sort: SortOrder,
    status?: TaskStatus,
    areaOfWork?: AreaOfWork,
    personInChargeId?: number,
  ): Promise<TaskResponseDto[]> {
    const anthology = await this.anthologyRepository.findOne({
      where: { id: anthologyId },
    });
    if (!anthology) {
      throw new NotFoundException(`Anthology with ID ${anthologyId} not found`);
    }

    const tasks = await this.taskRepository.find({
      where: {
        anthology: { id: anthologyId },
        status,
        areaOfWork,
        personInCharge: { id: personInChargeId },
      },
      relations: ['personInCharge', 'attachments', 'parentTask', 'subTasks'],
      order: { dueBy: sort },
    });

    return tasks.map((t) => this.toResponseDto(t));
  }

  async create(
    anthologyId: number,
    createTaskDto: CreateTaskDto,
  ): Promise<TaskResponseDto> {
    this.validateDates(createTaskDto.timeFrame, createTaskDto.dueBy);

    const anthology = await this.anthologyRepository.findOne({
      where: { id: anthologyId },
    });
    if (!anthology) {
      throw new NotFoundException(`Anthology with ID ${anthologyId} not found`);
    }

    let personInCharge: User | undefined;
    if (createTaskDto.personInChargeId) {
      personInCharge = await this.findPersonInCharge(
        anthologyId,
        createTaskDto.personInChargeId,
      );
    }

    const { parentTaskId, ...fields } = createTaskDto;
    // A new task has no id yet, so it can't be part of a cycle.
    const parentTask =
      parentTaskId != null
        ? await this.resolveParentTask(anthologyId, parentTaskId)
        : undefined;

    const task = this.taskRepository.create({
      ...fields,
      anthology,
      personInCharge,
      parentTask,
    });
    return this.toResponseDto(await this.taskRepository.save(task));
  }

  async update(
    anthologyId: number,
    taskId: number,
    updateTaskDto: UpdateTaskDto,
  ): Promise<TaskResponseDto> {
    const task = await this.taskRepository.findOne({
      where: { id: taskId, anthology: { id: anthologyId } },
      relations: ['personInCharge', 'attachments', 'parentTask', 'subTasks'],
    });
    if (!task) {
      throw new NotFoundException(
        `Task with ID ${taskId} not found in this anthology`,
      );
    }

    const { personInChargeId, parentTaskId, ...fields } = updateTaskDto;
    if (personInChargeId === null) {
      task.personInCharge = null;
    } else if (
      personInChargeId &&
      personInChargeId !== task.personInCharge?.id
    ) {
      // Only checked when it changes, so a task keeps someone who has since
      // left the OMCHAI until a staff member reassigns it.
      task.personInCharge = await this.findPersonInCharge(
        anthologyId,
        personInChargeId,
      );
    }

    // null removes the link, a number moves the task, undefined leaves it alone
    if (parentTaskId === null) {
      task.parentTask = null;
    } else if (parentTaskId !== undefined) {
      task.parentTask = await this.resolveParentTask(
        anthologyId,
        parentTaskId,
        taskId,
      );
    }

    this.validateDates(
      fields.timeFrame ?? task.timeFrame,
      fields.dueBy ?? task.dueBy,
    );

    Object.assign(task, fields);
    return this.toResponseDto(await this.taskRepository.save(task));
  }

  async remove(anthologyId: number, taskId: number): Promise<void> {
    const task = await this.taskRepository.findOne({
      where: { id: taskId, anthology: { id: anthologyId } },
    });
    if (!task) {
      throw new NotFoundException(
        `Task with ID ${taskId} not found in this anthology`,
      );
    }

    await this.taskRepository.remove(task);
  }

  async uploadAttachment(
    anthologyId: number,
    taskId: number,
    file: UploadedFileType,
  ): Promise<TaskResponseDto> {
    const task = await this.taskRepository.findOne({
      where: { id: taskId, anthology: { id: anthologyId } },
      relations: ['personInCharge', 'attachments', 'parentTask', 'subTasks'],
    });
    if (!task) {
      throw new NotFoundException(
        `Task with ID ${taskId} not found in this anthology`,
      );
    }

    const extension = extname(file.originalname);
    const key = `task-attachments/${anthologyId}-${taskId}-${Date.now()}${extension}`;

    const url = await this.s3Service.uploadFile(
      file.buffer,
      key,
      file.mimetype,
    );

    const taskAttachment = this.taskAttachmentRepository.create({
      fileName: file.originalname,
      fileUrl: url,
      task,
    });
    await this.taskAttachmentRepository.save(taskAttachment);

    task.attachments.push(taskAttachment);
    return this.toResponseDto(task);
  }

  async removeAttachment(
    anthologyId: number,
    taskId: number,
    attachmentId: number,
  ): Promise<void> {
    const taskAttachment = await this.taskAttachmentRepository.findOne({
      where: {
        id: attachmentId,
        task: { id: taskId, anthology: { id: anthologyId } },
      },
    });
    if (!taskAttachment) {
      throw new NotFoundException(
        `Attachment with ID ${attachmentId} not found for this task in this anthology`,
      );
    }

    await this.taskAttachmentRepository.remove(taskAttachment);
  }

  /** The user must exist and hold an OMCHAI role on this anthology. */
  private async findPersonInCharge(
    anthologyId: number,
    userId: number,
  ): Promise<User> {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new BadRequestException(`User with ID ${userId} not found`);
    }

    const assignment = await this.omchaiRepository.findOne({
      where: { user: { id: userId }, anthology: { id: anthologyId } },
    });
    if (!assignment) {
      throw new BadRequestException(
        `User with ID ${userId} is not on the OMCHAI for this anthology`,
      );
    }
    return user;
  }

  /**
   * Loads the task a sub-task is being put under and checks it is allowed:
   * it must exist, be in the same publication, and (when `taskId` is given,
   * i.e. on update) not make the task its own ancestor.
   */
  private async resolveParentTask(
    anthologyId: number,
    parentTaskId: number,
    taskId?: number,
  ): Promise<Task> {
    const parent = await this.taskRepository.findOne({
      where: { id: parentTaskId },
      relations: ['anthology', 'parentTask'],
    });
    if (!parent) {
      throw new BadRequestException(`Task with ID ${parentTaskId} not found`);
    }
    if (parent.anthology.id !== anthologyId) {
      throw new BadRequestException(
        'A sub-task must be in the same publication as its task',
      );
    }

    if (taskId !== undefined) {
      await this.assertNotAncestor(taskId, parent);
    }
    return parent;
  }

  /**
   * Walks up from the proposed parent to the root and fails if it meets
   * `taskId`, which would make the task its own sub-task, directly or further
   * down. Each hop is one query, but task trees are shallow.
   */
  private async assertNotAncestor(taskId: number, parent: Task): Promise<void> {
    const visited = new Set<number>();
    let current: Task | null = parent;

    while (current) {
      if (current.id === taskId) {
        throw new BadRequestException(
          'A task cannot be its own sub-task, directly or further down',
        );
      }
      // Stop if the data already contains a cycle, rather than loop forever
      if (visited.has(current.id) || !current.parentTask) {
        return;
      }
      visited.add(current.id);

      current = await this.taskRepository.findOne({
        where: { id: current.parentTask.id },
        relations: ['parentTask'],
      });
    }
  }

  private validateDates(timeFrame: Date, dueBy: Date): void {
    if (new Date(dueBy) < new Date(timeFrame)) {
      throw new BadRequestException('Due date cannot be before the time frame');
    }
  }

  private toResponseDto(t: Task): TaskResponseDto {
    return {
      id: t.id,
      name: t.name,
      note: t.note,
      areaOfWork: t.areaOfWork,
      status: t.status,
      timeFrame: t.timeFrame,
      dueBy: t.dueBy,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
      personInCharge: t.personInCharge
        ? {
            id: t.personInCharge.id,
            firstName: t.personInCharge.firstName,
            lastName: t.personInCharge.lastName,
          }
        : null,
      attachments: (t.attachments ?? []).map((a) => ({
        id: a.id,
        fileName: a.fileName,
        fileUrl: a.fileUrl,
      })),
      parentTask: t.parentTask ? this.toSummaryDto(t.parentTask) : null,
      // Sorted by id so the order doesn't depend on how the database joins
      subTasks: (t.subTasks ?? [])
        .map((s) => this.toSummaryDto(s))
        .sort((a, b) => a.id - b.id),
    };
  }

  private toSummaryDto(t: Task): TaskSummaryDto {
    return { id: t.id, name: t.name, status: t.status };
  }
}
