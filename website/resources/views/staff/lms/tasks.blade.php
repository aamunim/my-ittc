@extends('staff.layout')
@section('title', __('LMS: assignments'))
@php
    use App\Support\Local;
    $here = fn (array $with = []) => route('staff.lms.tasks', array_filter($with + ['subject' => $of, 'view' => $view === 'list' ? 'list' : null]));
    $names = ['draft' => [__('Draft'), __('Trainees do not see these yet.'), ''], 'open' => [__('Open now'), __('Being handed in now.'), 'b'], 'mark' => [__('To mark'), __('The last day is over and papers wait.'), 'y'], 'done' => [__('Finished'), __('The last day is over and all is marked.'), 'g']];
@endphp
@section('content')
    <div class="title"><div><h1>{{ __('Assignments') }}</h1><p id="howmany" data-fresh>{{ trans_choice(':n assignment|:n assignments', $count, ['n' => Local::digits($count)]) }}, {{ trans_choice(':n paper to mark|:n papers to mark', $waiting, ['n' => Local::digits($waiting)]) }}</p></div>@if ($subjects->isNotEmpty())<a class="btn" href="{{ route('staff.lms.task') }}" data-pane><x-icon name="plus"/>{{ __('New assignment') }}</a>@endif</div>
    @if ($subjects->isEmpty())<p>{{ __('First add a subject:') }} <a href="{{ route('staff.lms.subjects') }}">{{ __('Subjects and lessons') }}</a></p>@else
        <div class="tools">
            <nav class="chips" aria-label="{{ __('Subject') }}"><a href="{{ route('staff.lms.tasks', array_filter(['view' => $view === 'list' ? 'list' : null])) }}" @unless ($of) aria-current="true" @endunless>{{ __('All subjects') }}</a>@foreach ($subjects as $s)<a href="{{ $here(['subject' => $s->id]) }}" @if ($of === $s->id) aria-current="true" @endif>{{ $s->t('name') }}</a>@endforeach</nav>
            <nav class="seg" aria-label="{{ __('How they are shown') }}"><a href="{{ $here(['view' => null]) }}" @if ($view === 'board') aria-current="true" @endif><x-icon name="layout"/>{{ __('Board') }}</a><a href="{{ $here(['view' => 'list']) }}" @if ($view === 'list') aria-current="true" @endif><x-icon name="menu"/>{{ __('List') }}</a></nav>
        </div>
        @if ($view === 'board')
            <div class="kan" id="board" data-fresh>
                @foreach ($names as $key => [$name, $what])
                    @php $some = $stages[$key] ?? collect(); @endphp
                    <section @class(['none' => $some->isEmpty()])><h2>{{ $name }} <small>{{ Local::digits($some->count() + ($key === 'done' ? $over : 0)) }}</small></h2>
                        @forelse ($some as $t)
                            @php $marked = $t->papers_count - $t->new_count; $n = fn ($x) => Local::digits($x); @endphp
                            <a class="slip" href="{{ route('staff.lms.task.show', $t) }}" data-pane>
                                <small class="subj {{ $t->subject->colour() }}"><i></i>{{ $t->subject->t('name') }}</small><b>{{ $t->t('title') }}</b>
                                @if ($key === 'mark')
                                    <span class="meter"><i style="width:{{ round(100 * $marked / $t->papers_count) }}%"></i></span><small>{{ __(':n of :all marked', ['n' => $n($marked), 'all' => $n($t->papers_count)]) }}</small>
                                @elseif ($key !== 'draft')
                                    <span class="meter"><i style="width:{{ $t->given ? min(100, round(100 * $t->papers_count / $t->given)) : 0 }}%"></i></span><small>{{ __(':n of :all handed in', ['n' => $n($t->papers_count), 'all' => $n($t->given)]) }}</small>
                                @endif
                                <span class="ends">
                                    @if ($key === 'draft')<em class="tag">{{ __('Not given yet') }}</em>
                                    @elseif ($key === 'open')<em class="tag {{ $t->due_on->lte(today()->addDay()) ? 'r' : '' }}">{{ $t->left() }}</em>@if ($t->new_count)<em class="tag y">{{ trans_choice(':n to mark|:n to mark', $t->new_count, ['n' => $n($t->new_count)]) }}</em>@endif
                                    @elseif ($key === 'mark')<em class="tag y">{{ $t->new_count ? __('Last day was :day', ['day' => Local::shortDate($t->due_on)]) : __('Marks not published') }}</em>
                                    @elseif ($t->papers_avg_score !== null)<em class="tag g">{{ __('Average :n of :all', ['n' => $n(round($t->papers_avg_score, 1)), 'all' => $n($t->points())]) }}</em>
                                    @else<em class="tag">{{ __('Nobody handed it in') }}</em>@endif
                                    <small>{{ $t->batch?->label() ?? $t->subject->taughtBy() }}</small></span>
                            </a>
                        @empty<p>{{ $what }}</p>@endforelse
                        @if ($key === 'done' && $over)<a class="more" href="{{ $here(['view' => 'list']) }}">{{ __('See all') }}</a>@endif
                    </section>
                @endforeach
            </div>
        @elseif ($tasks->isEmpty())<p>{{ __('No assignments yet.') }}</p>
        @else
            <div class="box over" id="list" data-fresh><table class="tbl">
                <thead><tr><th>{{ __('Name') }}</th><th>{{ __('Teachers') }}</th><th>{{ __('Last day') }}</th><th class="n">{{ __('Handed in') }}</th><th class="n">{{ __('To mark') }}</th><th>{{ __('Stage') }}</th></tr></thead>
                <tbody>@foreach ($tasks as $t)<tr>
                    <td class="faced">@include('staff.lms.face', ['colourOf' => $t->subject, 'icon' => 'pen'])<a href="{{ route('staff.lms.task.show', $t) }}" data-pane><b>{{ $t->t('title') }}</b></a><small>{{ collect([$t->subject->t('name'), $t->batch?->label()])->filter()->join(', ') }}</small></td>
                    <td data-l="{{ __('Teachers') }}">{{ $t->subject->taughtBy() ?: __('None') }}</td><td data-l="{{ __('Last day') }}">{{ Local::date($t->due_on) }}</td>
                    <td class="n" data-l="{{ __('Handed in') }}">{{ __(':n of :all', ['n' => Local::digits($t->papers_count), 'all' => Local::digits($t->given)]) }}</td><td class="n" data-l="{{ __('To mark') }}">{{ Local::digits($t->new_count) }}</td>
                    <td data-l="{{ __('Stage') }}"><em class="tag {{ $names[$t->stage()][2] }}">{{ $names[$t->stage()][0] }}</em></td>
                </tr>@endforeach</tbody>
            </table></div>{{ $tasks->links('parts.pages') }}
        @endif
    @endif
@endsection
