{{-- An assignment in a list. --}}
@php
    $paper = $me->isTeacher() ? null : $t->mine();
    [$word, $colour] = $me->isTeacher() ? ($t->new_count ? [__(':n to mark', ['n' => App\Support\Local::digits($t->new_count)]), 'y'] : [__(':n papers', ['n' => App\Support\Local::digits($t->papers_count)]), '']) : ($paper?->tag() ?? ($t->takes(null) ? [__('To do'), 'y'] : [__('Not submitted'), 'r']));
@endphp
<li><a href="{{ route('learn.task', $t->id) }}"><span class="ico {{ $colour }}"><x-icon name="pen"/></span><span class="grow"><b>{{ $t->t('title') }}</b><small>{{ collect([$t->subject->t('name'), $me->isTeacher() ? $t->batch?->label() : null, $paper && $paper->state !== 'back' ? $paper->sentAt() : $t->left()])->filter()->join(', ') }}</small></span>@if ($t->draft_count)<span class="tag b">{{ __(':n to publish', ['n' => App\Support\Local::digits($t->draft_count)]) }}</span>@endif @if (! $t->is_published)<span class="tag">{{ __('Hidden') }}</span>@endif<span class="tag {{ $colour }}">{{ $word }}</span></a></li>
