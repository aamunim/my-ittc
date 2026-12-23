@extends('staff.layout')
@section('title', __('LMS: marks and results'))
@php use App\Support\{Gradebook, Local}; $names = Gradebook::names(); $n = fn ($x) => Local::digits($x); $here = fn ($b) => route('staff.lms.grades', ['subject' => $of->id, 'batch' => $b->id]); @endphp
@section('content')
    <div class="title"><div><h1>{{ __('Marks and results') }}</h1></div>
        @if ($rows?->isNotEmpty())
            @php $locked = $all->contains(fn ($r) => $r->grade?->isLocked()); $opened = $all->contains(fn ($r) => $r->grade?->opened_at); $ready = $all->filter(fn ($r) => $r->total !== null && (! $r->grade?->published || $r->changed))->count(); @endphp
            <p class="saved" data-said role="status"></p><a class="btn line" href="{{ route('staff.lms.grades.excel', [$of, $batch]) }}"><x-icon name="down"/>{{ __('Get Excel') }}</a>
            <a class="btn" id="topublish" data-fresh href="{{ route('staff.lms.grades.publish', [$of, $batch]) }}" data-pane data-saved>{{ __('Check and publish') }}@if ($ready) <span class="count">{{ $n($ready) }}</span>@endif</a>
        @endif</div>
    @if ($subjects->isEmpty())<p>{{ __('First add a subject:') }} <a href="{{ route('staff.lms.subjects') }}">{{ __('Subjects and lessons') }}</a></p>@else
        <div class="tools">
            <form class="find slim"><select name="subject" aria-label="{{ __('Subject') }}" data-go>@foreach ($subjects as $s)<option value="{{ $s->id }}" @selected($of->id === $s->id)>{{ $s->t('name') }}</option>@endforeach</select>
                @if ($batches->count() > 4)<select name="batch" aria-label="{{ __('Batch') }}" data-go>@foreach ($batches as $b)<option value="{{ $b->id }}" @selected($batch?->id === $b->id)>{{ $b->label() }}</option>@endforeach</select>@elseif ($batch)<input type="hidden" name="batch" value="{{ $batch->id }}">@endif
                <noscript><button class="btn line">{{ __('Show') }}</button></noscript></form>
            @if ($batches->count() <= 4)<nav class="seg" aria-label="{{ __('Batch') }}">@foreach ($batches as $b)<a href="{{ $here($b) }}" @if ($batch->is($b)) aria-current="true" @endif>{{ $b->label() }}</a>@endforeach</nav>@endif
            <span class="row"><a class="btn line" href="{{ route('staff.lms.grades.split', $of) }}" data-pane data-saved><x-icon name="tune"/>{{ __('Parts of the marks') }}</a>@if ($rows?->isNotEmpty())<a class="btn line" href="{{ route('staff.lms.grades.import', [$of, $batch]) }}" data-pane data-saved><x-icon name="up"/>{{ __('Marks from Excel') }}</a>@endif</span>
        </div>
        @if (! $rows || $rows->isEmpty())<p>{{ __('Nobody is in this batch yet.') }}</p>
        @else
            @if ($locked || $opened)<form class="lockbar" method="post" action="{{ route('staff.lms.grades.open', [$of, $batch]) }}">@csrf<x-icon name="lock"/>
                <span>{{ $opened ? __('The published marks are open for a change, for you and the teacher. Publishing locks them again.') : __('Published marks are locked. Trainees see a change only when you publish again.') }}</span>
                <button class="btn line" name="open" value="{{ $opened ? 0 : 1 }}">{{ $opened ? __('Lock them') : __('Open for a change') }}</button></form>@endif
            <form method="post" action="{{ route('staff.lms.grades.save', [$of, $batch]) }}" data-auto data-some>@csrf @method('PUT')
                <div class="box over"><table class="cells">
                    <thead><tr><th>{{ __('Trainee') }}</th>@foreach ($split as $part => $most)<th>{{ $names[$part] }}<small>{{ __('of :n', ['n' => $n($most)]) }}</small></th>@endforeach<th>{{ __('Total') }}<small>{{ __('of :n', ['n' => $n(100)]) }}</small></th></tr></thead>
                    <tbody>@foreach ($rows as $row)
                        @php $id = $row->student->id; $was = $row->grade?->published['parts'] ?? null; @endphp
                        <tr><th scope="row"><a href="{{ route('staff.lms.student', $id) }}" data-pane>{{ $row->student->name }}</a><small>{{ collect([$n($row->student->code), $row->waiting ? __(':n not marked yet', ['n' => $n($row->waiting)]) : null])->filter()->join(', ') }}</small></th>
                            @foreach ($split as $part => $most)<td><input name="marks[{{ $id }}][{{ $part }}]" value="{{ old("marks.$id.$part", $row->grade?->typed[$part] ?? '') }}" placeholder="{{ Gradebook::show($row->auto[$part]) }}" data-most="{{ $most }}" inputmode="decimal" maxlength="5" autocomplete="off" @readonly($row->grade?->isLocked()) aria-label="{{ $row->student->name }}, {{ $names[$part] }}">@php $moved = $was && ($was[$part] ?? null) != $row->parts[$part]; @endphp<i id="was{{ $id }}{{ $part }}" data-fresh @if ($moved) class="moved" title="{{ __('Published: :n', ['n' => Gradebook::show($was[$part] ?? null)]) }}" @endif></i></td>@endforeach
                            <td id="all{{ $id }}" data-fresh><b>{{ Gradebook::show($row->total) }}</b>@if ($row->changed)<em class="tag y">{{ __('Changed') }}</em>@elseif ($row->grade?->published)<em class="tag g">{{ __('Published') }}</em>@endif</td></tr>
                    @endforeach</tbody>
                </table></div><noscript><button class="btn">{{ __('Save') }}</button></noscript></form>
            <p class="muted hint">{{ __('The pale marks are worked out from assignments and quizzes. What you write in a box counts instead. Work not handed in by its last day counts as 0.') }} {{ __('Move with the arrow keys and Enter. A whole column can be pasted from Excel.') }}</p>
            {{ $rows->links('parts.pages') }}
        @endif
    @endif
    @if ($changes->isNotEmpty())<section class="box lms after"><h2>{{ __('Changed after publishing') }}</h2><ul class="rows">@foreach ($changes as $c)<li>@include('staff.lms.face', ['name' => $c->student->name, 'id' => $c->student_id])<span><b>{{ $c->student->name }}</b><small>{{ collect([$c->what, $c->who, Local::date($c->created_at), $c->why ? __('Why: :why', ['why' => $c->why]) : null])->filter()->join(', ') }}</small></span><span class="shift"><s>{{ $n($c->was) }}</s> → <b>{{ $c->now === null ? __('Empty') : $n($c->now) }}</b></span></li>@endforeach</ul></section>@endif
@endsection
