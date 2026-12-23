{{-- An assignment in a list. --}}
@php
    [$word, $colour] = $me->isTeacher() ? ($t->new_count ? [__(':n to mark', ['n' => App\Support\Local::digits($t->new_count)]), 'y'] : [__(':n papers', ['n' => App\Support\Local::digits($t->papers_count)]), '']) : $t->tag();
@endphp
<li><a href="{{ route('learn.task', $t->id) }}"><span class="ico {{ $colour }}"><x-icon name="pen"/></span><span class="grow"><b>{{ $t->t('title') }}</b><small>{{ $me->isTeacher() ? collect([$t->subject->t('name'), $t->batch?->label(), $t->left()])->filter()->join(', ') : $t->about() }}</small></span>@if ($t->draft_count)<span class="tag b">{{ __(':n to publish', ['n' => App\Support\Local::digits($t->draft_count)]) }}</span>@endif @if (! $t->is_published)<span class="tag">{{ __('Hidden') }}</span>@endif<span class="tag {{ $colour }}">{{ $word }}</span></a></li>
