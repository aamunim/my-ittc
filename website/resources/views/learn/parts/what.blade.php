{{-- What the assignment is, and how it is marked. --}}
@php use App\Support\{Learn, Local}; @endphp
<section>
    <h2>{{ __('The task') }}</h2>
    <div class="prose">{{ Learn::text($task->body) }}</div>
    @if ($task->file)<p class="row acts top0"><a class="btn line sm" href="{{ route('learn.task.file', $task->id) }}"><x-icon name="down"/>{{ $task->file->name }}.{{ $task->file->ext }}</a></p>@endif
    <h3 class="how">{{ __('How it is marked') }}</h3>
    <ul class="ls">@foreach ($task->rubric as [$what, $points])<li><div><span class="grow">{{ $what }}</span><b>{{ Local::digits($points) }}</b></div></li>@endforeach
        <li><div><b class="grow">{{ __('In all') }}</b><b>{{ Local::digits($task->points()) }}</b></div></li></ul>
</section>
