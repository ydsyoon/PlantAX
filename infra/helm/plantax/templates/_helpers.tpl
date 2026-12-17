{{- define "plantax.labels" -}}
app.kubernetes.io/part-of: plantax
app.kubernetes.io/managed-by: {{ .Release.Service }}
helm.sh/chart: {{ .Chart.Name }}-{{ .Chart.Version }}
{{- end -}}

{{- define "plantax.image" -}}
{{- $root := index . 0 -}}
{{- $w := index . 1 -}}
{{- if $w.image -}}
{{ $w.image }}
{{- else -}}
{{ $root.Values.global.imageRegistry }}/{{ index . 2 }}:{{ $root.Values.global.imageTag }}
{{- end -}}
{{- end -}}
