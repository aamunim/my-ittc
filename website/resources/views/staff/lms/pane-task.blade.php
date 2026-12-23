{{-- An assignment beside the page: what came for it, who is missing, and what is asked. --}}
@php
    use App\Support\{Learn, Local};
    $n = fn ($x) => Local::digits($x); $came = $papers->count(); $open = $task->lateBy() === 0; $first = $came || $missing->isNotEmpty() && $task->is_published ? 'papers' : 'what';
    $tabs = ['papers' => __('Papers').' '.$n($came), 'missing' => __('Not handed in').' '.$n($missing->count()), 'more' => trim(__('More time').' '.($task->extensions->count() ? $n($task->extensions->count()) : '')), 'what' => __('What to do')];
@endphp
<header><div><small class="subj {{ $task->subject->colour() }}"><i></i>{{ $task->subject->t('name') }}</small><h2>{{ $task->t('title') }}</h2><small>{{ $task->batch?->label() ?? __('All who learn the subject') }}, {{ $open ? $task->left() : __('Last day was :day', ['day' => Local::shortDate($task->due_on)]) }}</small></div></header>
<div class="in" data-tabs>
    @if ($task->is_published || $came)<div class="rings">@include('staff.lms.ring', ['of' => $all ? min(100, (int) round(100 * $came / $all)) : null, 'low' => ! $open && $came < $all / 2, 'name' => __('Handed in')])@include('staff.lms.ring', ['of' => $came ? (int) round(100 * ($came - $task->new_count) / $came) : null, 'low' => false, 'name' => __('Marked')])@include('staff.lms.ring', ['of' => ($done = $papers->where('state', 'done'))->isNotEmpty() && $task->points() ? (int) round(100 * $done->avg('score') / $task->points()) : null, 'low' => false, 'name' => __('Average')])</div>@endif
    <form method="post" action="{{ route('staff.lms.task.flip', $task) }}" data-auto>@csrf<label class="onoff"><span class="switch"><input type="checkbox" name="on" value="1" @checked($task->is_published)></span><span><b>{{ __('Trainees see it') }}</b><small>{{ __('They get a notice when it is first given.') }}</small></span></label></form><p class="saved" data-said role="status"></p>
    <div class="ptabs" role="tablist">@foreach ($tabs as $key => $label)<button type="button" role="tab" data-tab="{{ $key }}" aria-selected="{{ $key === $first ? 'true' : 'false' }}">{{ $label }}</button>@endforeach</div>
    <section data-part="papers" @if ($first !== 'papers') hidden @endif>
        @if ($zips)<p class="zips">@for ($i = 1; $i <= $zips; $i++)<a class="btn line small" href="{{ route('staff.lms.task.zip', $zips > 1 ? [$task, 'part' => $i] : $task) }}"><x-icon name="file"/>{{ $zips > 1 ? __('All papers, ZIP :n of :all', ['n' => $n($i), 'all' => $n($zips)]) : __('All papers in a ZIP') }}</a>@endfor</p>@endif
        <ul class="people">@forelse ($papers as $p)
            <li>@include('staff.lms.face', ['name' => $p->student->name, 'id' => $p->student_id])<span><a href="{{ route('staff.lms.student', $p->student) }}" data-pane>{{ $p->student->name }}</a><small>{{ collect([__('Roll :code', ['code' => $n($p->student->code)]), $p->sentAt(), $p->late(), $p->number()])->filter()->join(', ') }}</small>
                <small class="sides">@foreach ($p->files as $f)<a href="{{ route('staff.lms.paper.page', [$p, $f->id]) }}" target="_blank" rel="noopener">{{ __('Page :n', ['n' => $n($loop->iteration)]) }}</a>@endforeach</small></span>
                <em class="tag {{ $p->mark()[1] }}">{{ $p->state === 'done' ? $p->outOf() : $p->mark()[0] }}</em></li>
        @empty<li><span class="muted">{{ __('Nobody has handed it in yet.') }}</span></li>@endforelse</ul>
    </section>
    <section data-part="more" hidden>@include('staff.lms.more', ['of' => $task, 'to' => route('staff.lms.task.more', $task)])</section>
    <section data-part="missing" hidden>
        <ul class="people">@forelse ($missing as $s)<li>@include('staff.lms.face', ['name' => $s->name, 'id' => $s->id])<span><a href="{{ route('staff.lms.student', $s) }}" data-pane>{{ $s->name }}</a><small>{{ __('Roll :code', ['code' => $n($s->code)]) }}</small></span></li>@empty<li><span class="muted">{{ __('All have handed it in.') }}</span></li>@endforelse</ul>
    </section>
    <section data-part="what" @if ($first !== 'what') hidden @endif>
        @if ($task->body)<div class="text sunk">{{ Learn::text($task->body) }}</div>@endif
        <dl><dt>{{ __('Last day') }}</dt><dd>{{ Local::date($task->due_on) }}</dd><dt>{{ __('Teachers') }}</dt><dd>{{ $task->subject->taughtBy() ?: __('None') }}</dd>@foreach ($task->rubric as [$for, $points])<dt>{{ $for }}</dt><dd>{{ $n($points) }}</dd>@endforeach<dt>{{ __('Total') }}</dt><dd>{{ $n($task->points()) }}</dd><dt>{{ __('Counts towards the in-course total') }}</dt><dd>{{ $task->counts ? __('Yes') : __('No') }}</dd></dl>
        @if ($task->file)<a class="btn line small" href="{{ route('staff.lms.file', $task->file) }}" target="_blank" rel="noopener"><x-icon name="file"/>{{ $task->file->name }}.{{ $task->file->ext }}</a>@endif
    </section>
</div>
<footer><a class="btn" href="{{ route('staff.lms.task', $task) }}" data-pane><x-icon name="pen"/>{{ __('Change') }}</a><a class="btn line" href="{{ route('staff.lms.task', ['from' => $task->id]) }}" data-pane><x-icon name="plus"/>{{ __('A new one like it') }}</a>@unless ($came)<form method="post" action="{{ route('staff.lms.task.delete', $task) }}" data-ask="{{ __('Delete the assignment?') }}">@csrf @method('DELETE')<button class="link">{{ __('Delete the assignment') }}</button></form>@endunless</footer>
