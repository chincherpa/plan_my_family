export type AnniversaryKind = "birthday" | "wedding" | "relationship" | "memorial" | "other";

export type GiftStatus = "idea" | "bought" | "given";

export type TodoPriority = "low" | "medium" | "high" | "urgent";
export type TodoRecurrence = "daily" | "weekly" | "monthly" | "yearly";

export type Json = string | number | boolean | null | { [key: string]: Json } | Json[];

export interface Database {
  public: {
    Tables: {
      families: {
        Row: {
          id: string;
          name: string;
          calendar_start_hour: number;
          calendar_end_hour: number;
          meal_weekday_categories: Json;
          keyboard_shortcuts: Json;
          /** Vorlauf der Telegram-Erinnerung in Minuten, null = aus */
          telegram_reminder_minutes: number | null;
          /** Uhrzeit der Telegram-Morgenübersicht "HH:MM:SS", null = aus */
          telegram_digest_time: string | null;
          /** Telegram-Hinweis vor Ablauf von Gutscheinen */
          telegram_voucher_reminders: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          calendar_start_hour?: number;
          calendar_end_hour?: number;
          meal_weekday_categories?: Json;
          keyboard_shortcuts?: Json;
          telegram_reminder_minutes?: number | null;
          telegram_digest_time?: string | null;
          telegram_voucher_reminders?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          calendar_start_hour?: number;
          calendar_end_hour?: number;
          meal_weekday_categories?: Json;
          keyboard_shortcuts?: Json;
          telegram_reminder_minutes?: number | null;
          telegram_digest_time?: string | null;
          telegram_voucher_reminders?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      family_members: {
        Row: {
          id: string;
          family_id: string;
          name: string;
          color: string;
          cannot_be_alone: boolean;
          is_guardian: boolean;
          user_id: string | null;
          sort_order: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          family_id: string;
          name: string;
          color: string;
          cannot_be_alone?: boolean;
          is_guardian?: boolean;
          user_id?: string | null;
          sort_order?: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          family_id?: string;
          name?: string;
          color?: string;
          cannot_be_alone?: boolean;
          is_guardian?: boolean;
          user_id?: string | null;
          sort_order?: number;
          created_at?: string;
        };
        Relationships: [];
      };
      vehicles: {
        Row: {
          id: string;
          family_id: string;
          name: string;
          icon_emoji: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          family_id: string;
          name: string;
          icon_emoji?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          family_id?: string;
          name?: string;
          icon_emoji?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      appointments: {
        Row: {
          id: string;
          family_id: string;
          title: string;
          notes: string | null;
          start_time: string;
          end_time: string;
          travel_before_min: number;
          travel_after_min: number;
          vehicle_id: string | null;
          owner_id: string | null;
          is_all_family: boolean;
          is_event: boolean;
          recurrence_rule: string | null;
          recurrence_parent_id: string | null;
          exception_date: string | null;
          is_deleted: boolean;
          is_all_day: boolean;
          color: string | null;
          anniversary_kind: AnniversaryKind | null;
          anniversary_year_known: boolean;
          /** Serienvorkommen in Schulferien entfallen und zählen nicht mit */
          skip_school_holidays: boolean;
          /** Eingetragen, aber noch nicht zugesagt — wird abgeschwächt angezeigt */
          is_tentative: boolean;
          /** Als wichtig markiert — im Dashboard rot umrahmt */
          is_important: boolean;
          /** Erinnerung statt Termin: nur Titel, Person, Datum und Uhrzeit */
          is_reminder: boolean;
          /** Telegram-Benachrichtigung für diesen Termin / diese Erinnerung */
          telegram_notify: boolean;
          /** Findet zuhause statt — Erziehungsberechtigte gelten als anwesend */
          is_at_home: boolean;
          /** Ort (Adresse/Name) — anklickbar, öffnet Google Maps */
          location: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          family_id: string;
          title: string;
          notes?: string | null;
          start_time: string;
          end_time: string;
          travel_before_min?: number;
          travel_after_min?: number;
          vehicle_id?: string | null;
          owner_id?: string | null;
          is_all_family?: boolean;
          is_event?: boolean;
          is_all_day?: boolean;
          recurrence_rule?: string | null;
          recurrence_parent_id?: string | null;
          exception_date?: string | null;
          is_deleted?: boolean;
          color?: string | null;
          anniversary_kind?: AnniversaryKind | null;
          anniversary_year_known?: boolean;
          skip_school_holidays?: boolean;
          is_tentative?: boolean;
          is_important?: boolean;
          is_reminder?: boolean;
          telegram_notify?: boolean;
          is_at_home?: boolean;
          location?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          family_id?: string;
          title?: string;
          notes?: string | null;
          start_time?: string;
          end_time?: string;
          travel_before_min?: number;
          travel_after_min?: number;
          vehicle_id?: string | null;
          owner_id?: string | null;
          is_all_family?: boolean;
          is_event?: boolean;
          is_all_day?: boolean;
          recurrence_rule?: string | null;
          recurrence_parent_id?: string | null;
          exception_date?: string | null;
          is_deleted?: boolean;
          color?: string | null;
          anniversary_kind?: AnniversaryKind | null;
          anniversary_year_known?: boolean;
          skip_school_holidays?: boolean;
          is_tentative?: boolean;
          is_important?: boolean;
          is_reminder?: boolean;
          telegram_notify?: boolean;
          is_at_home?: boolean;
          location?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      appointment_participants: {
        Row: {
          appointment_id: string;
          member_id: string;
          is_supervisor: boolean;
        };
        Insert: {
          appointment_id: string;
          member_id: string;
          is_supervisor?: boolean;
        };
        Update: {
          appointment_id?: string;
          member_id?: string;
          is_supervisor?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "appointment_participants_appointment_id_fkey";
            columns: ["appointment_id"];
            isOneToOne: false;
            referencedRelation: "appointments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "appointment_participants_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "family_members";
            referencedColumns: ["id"];
          },
        ];
      };
      todos: {
        Row: {
          id: string;
          family_id: string;
          title: string;
          assignee_id: string | null;
          due_date: string | null;
          due_time: string | null;
          priority: TodoPriority;
          appointment_id: string | null;
          notes: string | null;
          recurrence: TodoRecurrence | null;
          is_done: boolean;
          completed_at: string | null;
          sort_order: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          family_id: string;
          title: string;
          assignee_id?: string | null;
          due_date?: string | null;
          due_time?: string | null;
          priority?: TodoPriority;
          appointment_id?: string | null;
          notes?: string | null;
          recurrence?: TodoRecurrence | null;
          is_done?: boolean;
          completed_at?: string | null;
          sort_order?: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          family_id?: string;
          title?: string;
          assignee_id?: string | null;
          due_date?: string | null;
          due_time?: string | null;
          priority?: TodoPriority;
          appointment_id?: string | null;
          notes?: string | null;
          recurrence?: TodoRecurrence | null;
          is_done?: boolean;
          completed_at?: string | null;
          sort_order?: number;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "todos_assignee_family_id_fkey";
            columns: ["assignee_id", "family_id"];
            isOneToOne: false;
            referencedRelation: "family_members";
            referencedColumns: ["id", "family_id"];
          },
        ];
      };
      todo_items: {
        Row: {
          id: string;
          todo_id: string;
          family_id: string;
          title: string;
          /** @deprecated seit Migration 029, stattdessen assignee_ids */
          assignee_id: string | null;
          assignee_ids: string[];
          is_done: boolean;
          sort_order: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          todo_id: string;
          family_id: string;
          title: string;
          assignee_id?: string | null;
          assignee_ids?: string[];
          is_done?: boolean;
          sort_order?: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          todo_id?: string;
          family_id?: string;
          title?: string;
          assignee_id?: string | null;
          assignee_ids?: string[];
          is_done?: boolean;
          sort_order?: number;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "todo_items_todo_family_id_fkey";
            columns: ["todo_id", "family_id"];
            isOneToOne: false;
            referencedRelation: "todos";
            referencedColumns: ["id", "family_id"];
          },
          {
            foreignKeyName: "todo_items_assignee_family_id_fkey";
            columns: ["assignee_id", "family_id"];
            isOneToOne: false;
            referencedRelation: "family_members";
            referencedColumns: ["id", "family_id"];
          },
        ];
      };
      notes: {
        Row: {
          id: string;
          family_id: string;
          title: string;
          body: string;
          is_important: boolean;
          is_private: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          family_id: string;
          title?: string;
          body?: string;
          is_important?: boolean;
          is_private?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          family_id?: string;
          title?: string;
          body?: string;
          is_important?: boolean;
          is_private?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      school_holidays: {
        Row: {
          id: string;
          family_id: string;
          name: string;
          /** "YYYY-MM-DD", einschließlich */
          start_date: string;
          /** "YYYY-MM-DD", einschließlich */
          end_date: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          family_id: string;
          name: string;
          start_date: string;
          end_date: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          family_id?: string;
          name?: string;
          start_date?: string;
          end_date?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      shopping_checks: {
        Row: {
          family_id: string;
          /** Montag der Kalenderwoche, "YYYY-MM-DD" */
          week_start: string;
          /** "<gericht>|<zutat>", normalisiert */
          item_key: string;
          checked_at: string;
        };
        Insert: {
          family_id: string;
          week_start: string;
          item_key: string;
          checked_at?: string;
        };
        Update: {
          family_id?: string;
          week_start?: string;
          item_key?: string;
          checked_at?: string;
        };
        Relationships: [];
      };
      meals: {
        Row: {
          id: string;
          family_id: string;
          /** Local date "YYYY-MM-DD" */
          date: string;
          lunch: string | null;
          dinner: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          family_id: string;
          date: string;
          lunch?: string | null;
          dinner?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          family_id?: string;
          date?: string;
          lunch?: string | null;
          dinner?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "meals_family_id_fkey";
            columns: ["family_id"];
            isOneToOne: false;
            referencedRelation: "families";
            referencedColumns: ["id"];
          },
        ];
      };
      vouchers: {
        Row: {
          id: string;
          family_id: string;
          title: string;
          given_by: string | null;
          recipient_ids: string[];
          participant_ids: string[];
          /** Letzter gültiger Tag "YYYY-MM-DD", null = kein Ablaufdatum */
          valid_until: string | null;
          notes: string | null;
          /** Tag der Einlösung "YYYY-MM-DD", null = noch offen */
          redeemed_on: string | null;
          /** Termin, an dem der Gutschein eingelöst werden soll */
          appointment_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          family_id: string;
          title: string;
          given_by?: string | null;
          recipient_ids?: string[];
          participant_ids?: string[];
          valid_until?: string | null;
          notes?: string | null;
          redeemed_on?: string | null;
          appointment_id?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          family_id?: string;
          title?: string;
          given_by?: string | null;
          recipient_ids?: string[];
          participant_ids?: string[];
          valid_until?: string | null;
          notes?: string | null;
          redeemed_on?: string | null;
          appointment_id?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      gift_ideas: {
        Row: {
          id: string;
          family_id: string;
          person: string;
          anniversary_id: string | null;
          title: string;
          notes: string | null;
          status: GiftStatus;
          given_on: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          family_id: string;
          person: string;
          anniversary_id?: string | null;
          title: string;
          notes?: string | null;
          status?: GiftStatus;
          given_on?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          family_id?: string;
          person?: string;
          anniversary_id?: string | null;
          title?: string;
          notes?: string | null;
          status?: GiftStatus;
          given_on?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      telegram_messages_sent: {
        Row: {
          member_id: string;
          message_key: string;
          sent_at: string;
        };
        Insert: {
          member_id: string;
          message_key: string;
          sent_at?: string;
        };
        Update: {
          member_id?: string;
          message_key?: string;
          sent_at?: string;
        };
        Relationships: [];
      };
      member_telegram: {
        Row: {
          member_id: string;
          family_id: string;
          bot_token: string;
          chat_id: string | null;
          enabled: boolean;
          updated_at: string;
        };
        Insert: {
          member_id: string;
          family_id: string;
          bot_token: string;
          chat_id?: string | null;
          enabled?: boolean;
          updated_at?: string;
        };
        Update: {
          member_id?: string;
          family_id?: string;
          bot_token?: string;
          chat_id?: string | null;
          enabled?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      telegram_reminders_sent: {
        Row: {
          appointment_id: string;
          occurrence_start: string;
          member_id: string;
          sent_at: string;
        };
        Insert: {
          appointment_id: string;
          occurrence_start: string;
          member_id: string;
          sent_at?: string;
        };
        Update: {
          appointment_id?: string;
          occurrence_start?: string;
          member_id?: string;
          sent_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      save_appointment_with_participants: {
        Args: {
          appointment_data: Json;
          participant_data: Json;
          existing_appointment_id?: string | null;
        };
        Returns: Json;
      };
      reorder_family_members: {
        Args: { member_ids: string[] };
        Returns: undefined;
      };
      notes_list: {
        Args: { pin: string };
        Returns: Json;
      };
      notes_save: {
        Args: { pin: string; note_data: Json; note_id?: string | null };
        Returns: Json;
      };
      notes_set_important: {
        Args: { pin: string; note_id: string; important: boolean };
        Returns: Json;
      };
      notes_delete: {
        Args: { pin: string; note_id: string };
        Returns: Json;
      };
      notes_change_pin: {
        Args: { current_pin: string; new_pin: string };
        Returns: Json;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}

// Convenience types
export type Family = Database["public"]["Tables"]["families"]["Row"];
export type FamilyMember = Database["public"]["Tables"]["family_members"]["Row"];
export type Vehicle = Database["public"]["Tables"]["vehicles"]["Row"];
export type Appointment = Database["public"]["Tables"]["appointments"]["Row"];
export type AppointmentParticipant = Database["public"]["Tables"]["appointment_participants"]["Row"];
export type Meal = Database["public"]["Tables"]["meals"]["Row"];
export type SchoolHoliday = Database["public"]["Tables"]["school_holidays"]["Row"];
export type Voucher = Database["public"]["Tables"]["vouchers"]["Row"];
export type GiftIdea = Database["public"]["Tables"]["gift_ideas"]["Row"];
export type Todo = Database["public"]["Tables"]["todos"]["Row"];
export type TodoItem = Database["public"]["Tables"]["todo_items"]["Row"];

/**
 * Notiz. Öffentliche (is_private = false) liegen direkt in der Tabelle `notes`,
 * private sind nur über die RPCs notes_* erreichbar (Migrationen 025/030).
 */
export type Note = Database["public"]["Tables"]["notes"]["Row"];

/** Appointment enriched with participants */
export interface AppointmentWithParticipants extends Appointment {
  participants: AppointmentParticipant[];
}

/** Todo enriched with its sub-items */
export interface TodoWithItems extends Todo {
  items: TodoItem[];
}
