export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      event_eligibility: {
        Row: {
          event_id: string
          guest_id: string
        }
        ComputedFields: never
        Insert: {
          event_id: string
          guest_id: string
        }
        Update: {
          event_id?: string
          guest_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_eligibility_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "wedding_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_eligibility_guest_id_fkey"
            columns: ["guest_id"]
            isOneToOne: false
            referencedRelation: "wedding_guests"
            referencedColumns: ["id"]
          },
        ]
      }
      invitation_groups: {
        Row: {
          created_at: string
          display_name: string
          id: string
          plus_one_slots: number
          preferred_language: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name: string
          id?: string
          plus_one_slots?: number
          preferred_language?: string
        }
        Update: {
          created_at?: string
          display_name?: string
          id?: string
          plus_one_slots?: number
          preferred_language?: string
        }
        Relationships: []
      }
      invitation_recipients: {
        Row: {
          access_valid_after: string
          created_at: string
          group_id: string
          id: string
          name: string
          preferred_language: string
          recipient_slot: number
          revoked_at: string | null
          sign_in_email: string
          token_hash: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          access_valid_after?: string
          created_at?: string
          group_id: string
          id?: string
          name: string
          preferred_language?: string
          recipient_slot: number
          revoked_at?: string | null
          sign_in_email: string
          token_hash?: string | null
          user_id?: string | null
        }
        Update: {
          access_valid_after?: string
          created_at?: string
          group_id?: string
          id?: string
          name?: string
          preferred_language?: string
          recipient_slot?: number
          revoked_at?: string | null
          sign_in_email?: string
          token_hash?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invitation_recipients_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "invitation_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          admin_slot: number
          id: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          admin_slot: number
          id?: string
          role?: string
          user_id: string
        }
        Update: {
          admin_slot?: number
          id?: string
          role?: string
          user_id?: string
        }
        Relationships: []
      }
      wedding_audit_log: {
        Row: {
          actor_user_id: string | null
          id: string
          new_value: Json | null
          old_value: Json | null
          record_id: string
          record_type: string
          recorded_at: string
        }
        ComputedFields: never
        Insert: {
          actor_user_id?: string | null
          id?: string
          new_value?: Json | null
          old_value?: Json | null
          record_id: string
          record_type: string
          recorded_at?: string
        }
        Update: {
          actor_user_id?: string | null
          id?: string
          new_value?: Json | null
          old_value?: Json | null
          record_id?: string
          record_type?: string
          recorded_at?: string
        }
        Relationships: []
      }
      wedding_contacts: {
        Row: {
          channel: string
          confirmed_by: string | null
          consent_at: string | null
          destination: string
          group_id: string
          id: string
          opted_out: boolean
        }
        ComputedFields: never
        Insert: {
          channel: string
          confirmed_by?: string | null
          consent_at?: string | null
          destination: string
          group_id: string
          id?: string
          opted_out?: boolean
        }
        Update: {
          channel?: string
          confirmed_by?: string | null
          consent_at?: string | null
          destination?: string
          group_id?: string
          id?: string
          opted_out?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "wedding_contacts_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "invitation_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      wedding_deliveries: {
        Row: {
          channel: string
          destination: string
          id: string
          provider_id: string | null
          reason: string | null
          send_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          channel: string
          destination: string
          id?: string
          provider_id?: string | null
          reason?: string | null
          send_id: string
          status: string
        }
        Update: {
          channel?: string
          destination?: string
          id?: string
          provider_id?: string | null
          reason?: string | null
          send_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "wedding_deliveries_send_id_fkey"
            columns: ["send_id"]
            isOneToOne: false
            referencedRelation: "wedding_sends"
            referencedColumns: ["id"]
          },
        ]
      }
      wedding_events: {
        Row: {
          id: string
          name: NonNullable<Json>
          published: boolean
          starts_at: string | null
          time_zone: string | null
          venue: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          id?: string
          name: NonNullable<Json>
          published?: boolean
          starts_at?: string | null
          time_zone?: string | null
          venue?: NonNullable<Json>
        }
        Update: {
          id?: string
          name?: NonNullable<Json>
          published?: boolean
          starts_at?: string | null
          time_zone?: string | null
          venue?: NonNullable<Json>
        }
        Relationships: []
      }
      wedding_guests: {
        Row: {
          email: string
          first_name: string
          group_id: string
          id: string
          is_plus_one: boolean
          last_name: string
          name: string
          whatsapp: string
        }
        ComputedFields: never
        Insert: {
          email?: string
          first_name?: string
          group_id: string
          id?: string
          is_plus_one?: boolean
          last_name?: string
          name: string
          whatsapp?: string
        }
        Update: {
          email?: string
          first_name?: string
          group_id?: string
          id?: string
          is_plus_one?: boolean
          last_name?: string
          name?: string
          whatsapp?: string
        }
        Relationships: [
          {
            foreignKeyName: "wedding_guests_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "invitation_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      wedding_photos: {
        Row: {
          caption: string
          created_at: string
          group_id: string
          id: string
          state: string
          storage_path: string
          uploader_id: string
        }
        ComputedFields: never
        Insert: {
          caption?: string
          created_at?: string
          group_id: string
          id?: string
          state?: string
          storage_path: string
          uploader_id: string
        }
        Update: {
          caption?: string
          created_at?: string
          group_id?: string
          id?: string
          state?: string
          storage_path?: string
          uploader_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wedding_photos_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "invitation_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      wedding_plus_ones: {
        Row: {
          group_id: string
          guest_id: string | null
          id: string
          slot: number
          state: string
          version: number
        }
        ComputedFields: never
        Insert: {
          group_id: string
          guest_id?: string | null
          id?: string
          slot: number
          state?: string
          version?: number
        }
        Update: {
          group_id?: string
          guest_id?: string | null
          id?: string
          slot?: number
          state?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "wedding_plus_ones_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "invitation_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wedding_plus_ones_guest_id_fkey"
            columns: ["guest_id"]
            isOneToOne: false
            referencedRelation: "wedding_guests"
            referencedColumns: ["id"]
          },
        ]
      }
      wedding_responses: {
        Row: {
          attending: boolean | null
          corrected_name: string
          dietary: string
          event_id: string
          group_id: string
          guest_id: string
          id: string
          meal: string
          saved_at: string
          saved_by: string | null
          version: number
        }
        ComputedFields: never
        Insert: {
          attending?: boolean | null
          corrected_name?: string
          dietary?: string
          event_id: string
          group_id: string
          guest_id: string
          id?: string
          meal?: string
          saved_at?: string
          saved_by?: string | null
          version?: number
        }
        Update: {
          attending?: boolean | null
          corrected_name?: string
          dietary?: string
          event_id?: string
          group_id?: string
          guest_id?: string
          id?: string
          meal?: string
          saved_at?: string
          saved_by?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "wedding_responses_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "wedding_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wedding_responses_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "invitation_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wedding_responses_guest_id_fkey"
            columns: ["guest_id"]
            isOneToOne: false
            referencedRelation: "wedding_guests"
            referencedColumns: ["id"]
          },
        ]
      }
      wedding_seats: {
        Row: {
          group_id: string
          guest_id: string
          guest_name: string
          id: string
          table_id: string
        }
        ComputedFields: never
        Insert: {
          group_id: string
          guest_id: string
          guest_name: string
          id?: string
          table_id: string
        }
        Update: {
          group_id?: string
          guest_id?: string
          guest_name?: string
          id?: string
          table_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wedding_seats_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "invitation_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wedding_seats_guest_id_fkey"
            columns: ["guest_id"]
            isOneToOne: true
            referencedRelation: "wedding_guests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wedding_seats_table_id_fkey"
            columns: ["table_id"]
            isOneToOne: false
            referencedRelation: "wedding_tables"
            referencedColumns: ["id"]
          },
        ]
      }
      wedding_sections: {
        Row: {
          body: NonNullable<Json>
          id: string
          position: number
          published: boolean
          slug: string
          title: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          body?: NonNullable<Json>
          id?: string
          position?: number
          published?: boolean
          slug: string
          title?: NonNullable<Json>
        }
        Update: {
          body?: NonNullable<Json>
          id?: string
          position?: number
          published?: boolean
          slug?: string
          title?: NonNullable<Json>
        }
        Relationships: []
      }
      wedding_sends: {
        Row: {
          body: string
          channels: string[]
          created_at: string
          dry_run: boolean
          group_ids: string[]
          id: string
          kind: string
          scheduled_at: string | null
          subject: string
        }
        ComputedFields: never
        Insert: {
          body: string
          channels?: string[]
          created_at?: string
          dry_run?: boolean
          group_ids?: string[]
          id?: string
          kind?: string
          scheduled_at?: string | null
          subject: string
        }
        Update: {
          body?: string
          channels?: string[]
          created_at?: string
          dry_run?: boolean
          group_ids?: string[]
          id?: string
          kind?: string
          scheduled_at?: string | null
          subject?: string
        }
        Relationships: []
      }
      wedding_settings: {
        Row: {
          id: boolean
          values: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          values?: NonNullable<Json>
        }
        Update: {
          id?: boolean
          values?: NonNullable<Json>
        }
        Relationships: []
      }
      wedding_songs: {
        Row: {
          artist: string
          cover_url: string | null
          group_id: string
          guest_id: string
          id: string
          title: string
          track_id: string | null
          track_url: string | null
        }
        ComputedFields: never
        Insert: {
          artist?: string
          cover_url?: string | null
          group_id: string
          guest_id: string
          id?: string
          title: string
          track_id?: string | null
          track_url?: string | null
        }
        Update: {
          artist?: string
          cover_url?: string | null
          group_id?: string
          guest_id?: string
          id?: string
          title?: string
          track_id?: string | null
          track_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "wedding_songs_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "invitation_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wedding_songs_guest_id_fkey"
            columns: ["guest_id"]
            isOneToOne: false
            referencedRelation: "wedding_guests"
            referencedColumns: ["id"]
          },
        ]
      }
      wedding_tables: {
        Row: {
          capacity: number
          id: string
          name: string
          x: number
          y: number
        }
        ComputedFields: never
        Insert: {
          capacity?: number
          id?: string
          name: string
          x?: number
          y?: number
        }
        Update: {
          capacity?: number
          id?: string
          name?: string
          x?: number
          y?: number
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      wedding_assign_seat: {
        Args: { p_guest: string; p_table: string }
        Returns: boolean
      }
      wedding_can_access_group: {
        Args: { target_group: string }
        Returns: boolean
      }
      wedding_create_invitation: {
        Args: {
          p_companions: string[]
          p_email: string
          p_events: string[]
          p_group: string
          p_group_name: string
          p_language: string
          p_name: string
          p_slots: number
        }
        Returns: Json
      }
      wedding_has_invitation: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      wedding_is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      wedding_save_guest_contact: {
        Args: {
          p_consent: boolean
          p_email: string
          p_first: string
          p_guest: string
          p_last: string
          p_whatsapp: string
        }
        Returns: boolean
      }
      wedding_save_plus_one: {
        Args: {
          p_declined: boolean
          p_name: string
          p_slot: string
          p_version: number
        }
        Returns: Json
      }
      wedding_save_response: {
        Args: {
          p_attending: boolean
          p_dietary: string
          p_event: string
          p_guest: string
          p_meal: string
          p_name: string
          p_version: number
        }
        Returns: Json
      }
      wedding_seating_visible: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
