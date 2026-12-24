import { Anthology } from 'src/anthology/anthology.entity';
import { User } from 'src/users/user.entity';
import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Relation,
  Unique,
} from 'typeorm';

export enum OmchaiRole {
  OWNER = 'OWNER',
  MANAGER = 'MANAGER',
  CONSULTED = 'CONSULTED',
  HELPER = 'HELPER',
  APPROVER = 'APPROVER',
  INFORMED = 'INFORMED',
}

// A person holds at most one role per publication
@Entity()
@Unique('UQ_omchais_user_anthology', ['user', 'anthology'])
export class Omchai {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({
    type: 'enum',
    enum: OmchaiRole,
  })
  role: OmchaiRole;

  @Column({
    type: 'date',
    name: 'datetime_assigned',
    default: () => 'CURRENT_DATE',
  })
  datetimeAssigned: Date;

  @ManyToOne(() => User, (user) => user.omchaiAssignments)
  @JoinColumn({ name: 'user_id' })
  user: Relation<User>;

  @ManyToOne(() => Anthology, (anthology) => anthology.omchaiAssignments)
  @JoinColumn({ name: 'anthology_id' })
  anthology: Relation<Anthology>;
}
