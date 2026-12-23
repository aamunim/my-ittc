{{-- A material beside the page: what it is, who opened it, and its switches. --}}
@php use App\Support\{Learn, Local}; $f = $m->file ?? $m->source; @endphp
<header>@include('staff.lms.kind', ['kind' => $m->kind])<div><h2>{{ $m->t('title') }}</h2></div></header>
<div class="in">
    @if ($m->kind === 'picture' && $m->file)<img class="big" src="{{ route('staff.lms.file', $m->file) }}" alt="">
    @elseif ($m->kind === 'audio' && $m->file)<audio controls preload="none" src="{{ route('staff.lms.file', $m->file) }}"></audio>
    @elseif ($m->kind === 'note')<div class="text sunk">{{ Learn::text($m->body) }}</div>
    @elseif ($m->kind !== 'link')<div class="peek sunk"><span class="leaf k-{{ $m->kind }}"><i></i><i></i><i></i><i></i><i></i></span></div>@endif
    @include('staff.lms.material-tags')
    <dl>
        <dt>{{ __('Subject') }}</dt><dd>{{ $m->subject->t('name') }}</dd>
        <dt>{{ __('Lesson') }}</dt><dd>{{ $m->lesson?->t('title') ?? __('Whole subject') }}</dd>
        <dt>{{ $m->kind === 'link' ? __('Site') : __('Size') }}</dt><dd>{{ $m->about() }}</dd>
        <dt>{{ __('Opened by') }}</dt><dd>{{ __(':n of :all trainees', ['n' => Local::digits($opened), 'all' => Local::digits($all)]) }}</dd>
    </dl>
    @foreach (['is_published' => __('Trainees can see it'), 'is_downloadable' => __('Can be downloaded')] as $flag => $label)
        @if ($flag === 'is_published' || ! in_array($m->kind, ['note', 'link']))<form method="post" action="{{ route('staff.lms.material.flip', $m) }}" data-auto>@csrf<input type="hidden" name="flag" value="{{ $flag }}"><label class="onoff"><span class="switch"><input type="checkbox" name="on" value="1" @checked($m->$flag)></span><b>{{ $label }}</b></label></form>@endif
    @endforeach
    <p class="saved" data-said role="status"></p>
</div>
<footer><a class="btn" href="{{ route('staff.lms.material', $m) }}" data-pane><x-icon name="pen"/>{{ __('Change') }}</a>@if ($f)<a class="btn line" href="{{ route('staff.lms.file', $f) }}" target="_blank" rel="noopener"><x-icon name="file"/>{{ __('Open the file') }}</a>@elseif ($m->kind === 'link')<a class="btn line" href="{{ $m->link }}" target="_blank" rel="noopener noreferrer"><x-icon name="link"/>{{ __('Open the link') }}</a>@endif
    <form method="post" action="{{ route('staff.lms.material.delete', $m) }}" data-ask="{{ __(':title: delete it? The file goes too.', ['title' => $m->t('title')]) }}">@csrf @method('DELETE')<button class="link">{{ __('Delete the material') }}</button></form></footer>
