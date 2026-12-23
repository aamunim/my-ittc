{{-- The boxes of a gradebook: for teachers, and for staff. An empty box takes what is counted, shown in grey. --}}
@php use App\Support\{Gradebook, Local}; @endphp
<div class="over"><table class="tbl marks">
    <thead><tr><th>{{ __('Name') }}</th>@foreach ($split as $part => $most)<th class="n">{{ Gradebook::names()[$part] }} ({{ Local::digits($most) }})</th>@endforeach<th class="n">{{ __('Total') }} ({{ Local::digits(100) }})</th></tr></thead>
    <tbody>@foreach ($rows as $row)<tr>
        <td><b>{{ $row->student->name }}</b><small>{{ collect([Local::digits($row->student->code), $row->waiting ? __(':n not marked yet', ['n' => Local::digits($row->waiting)]) : null])->filter()->join(', ') }}</small></td>
        @foreach ($split as $part => $most)<td class="n" data-l="{{ Gradebook::names()[$part] }}"><input name="marks[{{ $row->student->id }}][{{ $part }}]" value="{{ old("marks.{$row->student->id}.$part", $row->grade?->typed[$part] ?? '') }}" placeholder="{{ Gradebook::show($row->auto[$part]) }}" inputmode="decimal" maxlength="5" autocomplete="off" @readonly($row->grade?->isLocked()) aria-label="{{ $row->student->name }}, {{ Gradebook::names()[$part] }}"></td>@endforeach
        <td class="n" data-l="{{ __('Total') }}"><b>{{ Gradebook::show($row->total) }}</b>@if ($row->changed)<span class="tag y">{{ __('Changed') }}</span>@elseif ($row->grade?->published)<span class="tag g">{{ $row->grade->isLocked() ? __('Published') : __('Open now') }}</span>@endif</td>
    </tr>@endforeach</tbody>
</table></div>
