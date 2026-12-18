export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export interface Database {
  public: {
    Tables: {
      report_runs: {
        Row: {
          report_id: string;
          owner_id: string;
          request_key: string;
          idempotency_key: string;
          period: string;
          start_date: string;
          end_date: string;
          filters: Json;
          status: string;
          error_message: string | null;
          generated_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          report_id?: string;
          owner_id: string;
          request_key: string;
          idempotency_key: string;
          period: string;
          start_date: string;
          end_date: string;
          filters?: Json;
          status?: string;
          error_message?: string | null;
          generated_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          report_id?: string;
          owner_id?: string;
          request_key?: string;
          idempotency_key?: string;
          period?: string;
          start_date?: string;
          end_date?: string;
          filters?: Json;
          status?: string;
          error_message?: string | null;
          generated_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      source_records: {
        Row: {
          id: string;
          report_id: string;
          source: string;
          source_record_id: string;
          normalized_data: Json;
          raw_data: Json | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          report_id: string;
          source: string;
          source_record_id: string;
          normalized_data: Json;
          raw_data?: Json | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          report_id?: string;
          source?: string;
          source_record_id?: string;
          normalized_data?: Json;
          raw_data?: Json | null;
          created_at?: string;
        };
        Relationships: [];
      };
      report_metrics: {
        Row: {
          id: string;
          report_id: string;
          source: string;
          metrics: Json | null;
          source_status: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          report_id: string;
          source: string;
          metrics?: Json | null;
          source_status?: Json;
          created_at?: string;
        };
        Update: {
          id?: string;
          report_id?: string;
          source?: string;
          metrics?: Json | null;
          source_status?: Json;
          created_at?: string;
        };
        Relationships: [];
      };
      report_insights: {
        Row: {
          id: string;
          report_id: string;
          executive_summary: string;
          overall_status: string;
          key_findings: Json;
          risks: Json;
          recommendations: Json;
          limitations: Json;
          data_quality_summary: Json;
          ai_model: string | null;
          ai_metadata: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          report_id: string;
          executive_summary: string;
          overall_status: string;
          key_findings?: Json;
          risks?: Json;
          recommendations?: Json;
          limitations?: Json;
          data_quality_summary?: Json;
          ai_model?: string | null;
          ai_metadata?: Json;
          created_at?: string;
        };
        Update: {
          id?: string;
          report_id?: string;
          executive_summary?: string;
          overall_status?: string;
          key_findings?: Json;
          risks?: Json;
          recommendations?: Json;
          limitations?: Json;
          data_quality_summary?: Json;
          ai_model?: string | null;
          ai_metadata?: Json;
          created_at?: string;
        };
        Relationships: [];
      };
      data_quality_issues: {
        Row: {
          id: string;
          report_id: string;
          source: string;
          record_id: string | null;
          field: string | null;
          issue_type: string;
          severity: string;
          message: string;
          affected_metrics: Json;
          issue_fingerprint: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          report_id: string;
          source: string;
          record_id?: string | null;
          field?: string | null;
          issue_type: string;
          severity: string;
          message: string;
          affected_metrics?: Json;
          issue_fingerprint: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          report_id?: string;
          source?: string;
          record_id?: string | null;
          field?: string | null;
          issue_type?: string;
          severity?: string;
          message?: string;
          affected_metrics?: Json;
          issue_fingerprint?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      workflow_errors: {
        Row: {
          id: string;
          report_id: string | null;
          workflow_name: string;
          node_name: string | null;
          execution_id: string | null;
          error_message: string;
          retry_count: number;
          error_details: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          report_id?: string | null;
          workflow_name: string;
          node_name?: string | null;
          execution_id?: string | null;
          error_message: string;
          retry_count?: number;
          error_details?: Json;
          created_at?: string;
        };
        Update: {
          id?: string;
          report_id?: string | null;
          workflow_name?: string;
          node_name?: string | null;
          execution_id?: string | null;
          error_message?: string;
          retry_count?: number;
          error_details?: Json;
          created_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      claim_report_run: {
        Args: {
          p_period: string;
          p_start_date: string;
          p_end_date: string;
          p_filters: Json;
          p_refresh: boolean;
          p_idempotency_key: string;
        };
        Returns: Json;
      };
      fail_report_run: {
        Args: { p_report_id: string; p_error_message: string };
        Returns: Json;
      };
      persist_report: {
        Args: { p_payload: Json };
        Returns: Json;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
