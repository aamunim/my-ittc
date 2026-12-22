@extends('learn.layout')
@section('title', $task->t('title'))
@php use App\Support\{Learn, Local}; $takes = $task->takes($mine); $late = $task->lateBy(); $shown = $mine?->isShown(); $page = fn ($f) => route('learn.paper.page', [$mine->id, $f->id]); @endphp
@section('content')
    @include('learn.parts.back', ['to' => route('learn.work'), 'label' => __('Assignments')])
    <h1>{{ $task->t('title') }}</h1>
    <p class="sub">{{ $task->subject->t('name') }}. {{ __('Last day :day', ['day' => Local::date($task->due_on)]) }}</p>
    @if ($mine?->state === 'done')
        @unless ($shown)@include('learn.locked')@endunless
    @elseif ($mine && $mine->state !== 'back')
        <div class="fee okay"><x-icon name="done"/><div class="grow"><b>{{ __('Submitted') }}, {{ $mine->sentAt() }}</b><br>{{ __('Receipt :no. The marks come when the teacher publishes them.', ['no' => $mine->number()]) }}</div></div>
    @elseif ($mine)
        <div class="fee"><x-icon name="back"/><b class="grow">{{ __('The teacher sent it back. Please do it again.') }}</b></div>
    @endif
    <div class="two{{ $shown ? ' res' : '' }}">
        <div class="stk">
            @if ($takes && $me->shut('submit'))
                @include('learn.locked')
            @elseif ($takes)
                <section>
                    <h2>{{ $mine ? __('Submit again') : __('Your answer') }}</h2>
                    @if (! $mine && $late)<p class="say">{{ Learn::late() === 'cut' ? __('The last day is over. :n% is cut for each day.', ['n' => Local::digits(Learn::CUT)]) : __('The last day is over, but it is still taken.') }}</p>@endif
                    @if ($mine?->state === 'sent')<p>{{ __('You can still change it until the last day. The new pages take the place of the old ones.') }}</p>@endif
                    <form method="post" action="{{ route('learn.task.submit', $task->id) }}" enctype="multipart/form-data" data-pages data-cap="{{ $cap }}" data-most="{{ App\Http\Controllers\Learn\WorkController::PAGES }}" data-out="{{ __('Remove page') }}" data-large="{{ __('The pages are too large together. At most :n MB.', ['n' => Local::digits($cap)]) }}" data-many="{{ __('Please add your pages: at most :n files.', ['n' => Local::digits(App\Http\Controllers\Learn\WorkController::PAGES)]) }}" data-wait="{{ __('Sending…') }}">
                        @csrf
                        <label class="drop"><x-icon name="cam"/><b>{{ __('Add photos of your pages, or a PDF') }}</b><input type="file" name="pages[]" multiple accept="image/jpeg,image/png,image/webp,application/pdf" required><small>{{ __('In the order of the pages. Up to :n MB in all.', ['n' => Local::digits($cap)]) }}</small></label>
                        <ul class="pgs" data-list></ul>
                        <p class="bad" data-bad role="alert" hidden></p>
                        <button class="btn blue">{{ __('Submit') }}</button>
                    </form>
                </section>
            @elseif (! $mine)
                <p class="say">{{ __('The last day is over, and it is not taken any more.') }}</p>
            @endif
            @if ($mine)<section><h2>{{ $shown ? __('Your paper, marked') : __('Your pages') }}</h2>@include($shown ? 'learn.parts.marked' : 'learn.parts.paper', ['paper' => $mine])</section>@endif
        </div>
        <div class="stk">
            @if ($shown)
                @if ($mine->state === 'done')
                    <section><p class="mk">{{ Local::digits($mine->score) }}<em> / {{ Local::digits($task->points()) }}</em></p>
                        <ul class="rb">@foreach ($task->rubric as $i => [$what, $points])<li><span>{{ $what }}</span><b>{{ Local::digits($mine->marks[$i] ?? 0) }} / {{ Local::digits($points) }}</b><span class="bar"><i style="width:{{ 100 * ($mine->marks[$i] ?? 0) / $points }}%"></i></span></li>@endforeach</ul>
                        @if ($mine->cut)<small>{{ __(':late, so :n% is cut.', ['late' => $mine->late() ?? __('Late'), 'n' => Local::digits($mine->cut)]) }}</small>@endif</section>
                @endif
                <section><h2>{{ __("Teacher's comment") }}</h2>@include('learn.parts.comment', ['paper' => $mine])</section>
            @endif
            @include('learn.parts.what')
        </div>
    </div>
@endsection
