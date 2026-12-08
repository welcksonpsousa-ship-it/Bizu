-- cx_questoes_assunto_idx e cx_questoes_assunto_id_idx eram idênticos (btree em assunto_id): mantém o primeiro.
drop index if exists public.cx_questoes_assunto_idx;
